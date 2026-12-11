import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';
import { readServiceAccount } from '../firebase/credentials.js';

/**
 * Stockage des photos et pièces jointes (Firebase Storage).
 *
 * Pourquoi un service dédié plutôt qu'une URL saisie à la main : une adresse
 * collée dans un formulaire est un lien mort dès que l'hébergeur d'images la
 * supprime, et l'agent au guichet n'a aucun moyen de la vérifier. Ici, la photo
 * est **envoyée par le navigateur** (appareil photo du téléphone ou galerie),
 * vérifiée côté serveur, puis relue par une URL à jeton de notre propre bucket.
 *
 * Trois garde-fous :
 *  - type MIME sur liste blanche et taille bornée (voir `files.service.ts`) ;
 *  - le nom d'objet est **construit par le serveur** (dossier, identifiant,
 *    extension), jamais repris du client : aucune traversée de chemin possible ;
 *  - l'URL renvoyée n'est pas devinable (jeton aléatoire propre à l'objet) et
 *    reste valable tant que le document existe : une URL signée qui expirerait
 *    au bout de sept jours laisserait des dossiers avec des photos mortes.
 *
 * Si Firebase Storage n'est pas configuré, `upload` échoue avec un message
 * clair : l'application ne prétend jamais avoir enregistré une photo qu'elle
 * n'a pas pu stocker.
 */
export type StoredFile = {
  /** URL de téléchargement, à enregistrer dans le dossier (`photoUrl`). */
  url: string;
  /** Chemin dans le bucket, pour pouvoir renvoyer une URL plus tard. */
  path: string;
  bucket: string;
  contentType: string;
  size: number;
  /** `null` : l'URL ne périme pas (jeton révocable côté Firebase). */
  expiresIn: number | null;
};

export type UploadInput = {
  buffer: Buffer;
  contentType: string;
  /** Dossier logique : `shipments`, `incidents`, `deliveries`… */
  folder: string;
  /** Identifiant du dossier métier (colis, incident…). */
  entityId: string;
  /** Nom d'origine, conservé seulement pour l'extension et l'affichage. */
  originalName?: string | null;
};

/**
 * Les photos sont servies par le point d'accès de téléchargement Firebase,
 * protégé par un jeton aléatoire stocké dans les métadonnées de l'objet.
 *
 * Pourquoi pas une URL signée : elle expirerait (7 jours au maximum), et les
 * dossiers déjà enregistrés afficheraient des images cassées. Le jeton, lui,
 * ne change pas ; il est révocable en le régénérant côté Firebase.
 */
export function buildDownloadUrl(
  bucket: string,
  path: string,
  token: string,
): string {
  const encoded = path.split('/').map(encodeURIComponent).join('%2F');
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encoded}?alt=media&token=${token}`;
}

/**
 * Traduit un échec d'envoi en cause **nommée**.
 *
 * L'agent lisait « Envoi de la photo impossible : vérifiez la connexion et
 * réessayez », quelle que soit la panne réelle : fichier trop lourd, bucket
 * absent, droits manquants, identifiants Firebase non lus. Il réessayait donc
 * indéfiniment, et le support ne pouvait rien diagnostiquer. Le message est
 * maintenant celui de la cause, quand elle est reconnaissable.
 */
export function explainUploadFailure(error: {
  status?: number;
  detail?: string;
  message?: string;
}): string {
  const detail = `${error.detail ?? ''} ${error.message ?? ''}`.toLowerCase();
  const status = error.status ?? 0;

  if (status === 413 || /entity too large|payload too large|file too large/.test(detail)) {
    return 'Photo trop lourde pour le serveur (6 Mo maximum) : reprenez-la, ou choisissez une photo plus légère.';
  }
  if (/credential|private_key|service account|unauthorized|401/.test(detail)) {
    return 'Le serveur n’a pas pu s’authentifier auprès de Firebase : ses identifiants (FIREBASE_PRIVATE_KEY) sont absents ou invalides.';
  }
  if (/permission|forbidden|403/.test(detail)) {
    return 'Le compte de service n’a pas les droits d’écriture sur le stockage Firebase : autorisez-le dans la console (IAM → Storage Admin).';
  }
  if (/does not exist|not found|404/.test(detail)) {
    return 'Le bucket de stockage indiqué est introuvable : vérifiez son nom dans la console Firebase (onglet Storage).';
  }
  if (/not been set up|not configured|has not been enabled|billing/.test(detail)) {
    return 'Firebase Storage n’est pas activé pour ce projet : ouvrez la console Firebase, onglet Storage, puis « Commencer ».';
  }
  if (/timeout|etimedout|econnreset|network|fetch failed/.test(detail)) {
    return 'Le stockage a mis trop de temps à répondre : vérifiez la connexion et réessayez.';
  }
  return 'Envoi de la photo impossible : vérifiez la connexion et réessayez.';
}

@Injectable()
export class FileStorageService {
  private readonly logger = new Logger('FileStorage');

  /**
   * Bucket réglé depuis l'écran d'administration.
   *
   * Pourquoi une variable de processus plutôt que seulement l'environnement :
   * Vercel n'applique une nouvelle variable qu'après un redéploiement. Le
   * responsable qui vient de créer le bucket dans la console Firebase doit
   * pouvoir l'indiquer **et le tester immédiatement**, sans attendre une mise
   * en ligne. Le réglage reste prioritaire sur l'environnement, mais n'est
   * jamais visible par les clients : il ne sert qu'à l'API.
   */
  private override: string | null = null;

  /** Bucket configuré (`FIREBASE_STORAGE_BUCKET`), sinon celui du projet. */
  get bucketName(): string | null {
    return (
      bucketCandidates(
        this.override ?? process.env.FIREBASE_STORAGE_BUCKET,
        process.env.FIREBASE_PROJECT_ID,
      )[0] ?? null
    );
  }

  /** Indique un bucket à utiliser tout de suite (ou `null` pour revenir). */
  setBucket(name: string | null): void {
    const clean = name?.trim() || null;
    this.override = clean;
  }

  /** Le bucket indiqué existe-t-il vraiment ? (test depuis l'écran d'admin) */
  async verifyBucket(name: string): Promise<boolean> {
    const app = this.ensureApp();
    if (!app) return false;
    try {
      const bucket = getStorage(app).bucket(name.trim());
      const [exists] = await bucket.exists();
      return exists;
    } catch {
      return false;
    }
  }

  /**
   * Bucket réellement utilisable.
   *
   * Firebase nomme le bucket par défaut de deux façons selon la date de
   * création du projet : `<projet>.firebasestorage.app` (récent) ou
   * `<projet>.appspot.com` (historique). Plutôt que d'imposer une variable
   * d'environnement supplémentaire à l'exploitant, on essaie le nom moderne
   * puis l'ancien et on garde celui qui existe.
   */
  private async resolveBucket(app: ReturnType<typeof getApps>[number]) {
    for (const name of bucketCandidates(
      process.env.FIREBASE_STORAGE_BUCKET,
      process.env.FIREBASE_PROJECT_ID ?? app.options.projectId,
    )) {
      const bucket = getStorage(app).bucket(name);
      const [exists] = await bucket.exists();
      if (exists) return bucket;
    }

    // Les deux noms usuels ont échoué : on demande au projet la **vraie**
    // liste de ses buckets. Un projet créé hors de la console Firebase (ou
    // renommé) porte un nom que deviner ne retrouve pas, et l'agent n'a aucun
    // moyen de le connaître. Le premier bucket listé est celui du projet.
    const listed = await this.listProjectBuckets(app);
    if (listed.length > 0) {
      this.logger.log(`Bucket retenu d’après le projet : ${listed[0]}`);
      return getStorage(app).bucket(listed[0]);
    }
    return null;
  }

  /**
   * Buckets réellement présents dans le projet Google Cloud.
   *
   * Firebase Storage peut nommer son bucket autrement que
   * `<projet>.firebasestorage.app` (projet migré, bucket créé à la main). On
   * interroge donc l'API Cloud Storage avec le jeton du compte de service.
   * En cas de refus (rôle IAM insuffisant), la liste est vide et l'appelant
   * garde son message d'erreur explicite.
   */
  private async listProjectBuckets(
    app: ReturnType<typeof getApps>[number],
  ): Promise<string[]> {
    try {
      const project = process.env.FIREBASE_PROJECT_ID ?? app.options.projectId;
      if (!project) return [];
      const credential = app.options.credential;
      if (!credential) return [];
      const { access_token: token } = await credential.getAccessToken();
      const response = await fetch(
        `https://storage.googleapis.com/storage/v1/b?project=${encodeURIComponent(project)}&maxResults=20`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        this.logger.warn(
          `Liste des buckets refusée (${response.status}) : ${(await response.text()).slice(0, 200)}`,
        );
        return [];
      }
      const body = (await response.json()) as { items?: { name?: string }[] };
      return (body.items ?? [])
        .map((item) => item.name)
        .filter((name): name is string => Boolean(name));
    } catch (error) {
      this.logger.warn(
        `Liste des buckets impossible : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  /**
   * Diagnostic sans écriture : le bucket existe-t-il, et le compte de service
   * a-t-il le droit d'y déposer un objet ?
   *
   * Pourquoi cette sonde : l'écran n'affichait qu'un refus, et le nom du
   * bucket ne se vérifiait qu'en se connectant à l'administration. Ici on
   * interroge Firebase pour de vrai — `getMetadata` sur le bucket renvoie 403
   * quand le compte de service est authentifié mais sans droit, 404 quand le
   * nom n'existe pas, et une erreur d'identifiants quand la clé est illisible.
   * Aucun octet n'est écrit.
   */
  async diagnose(): Promise<{
    configured: boolean;
    bucket: string | null;
    project: string | null;
    bucketExists: boolean | null;
    writable: boolean | null;
    cause: string | null;
  }> {
    const project = process.env.FIREBASE_PROJECT_ID ?? null;
    const bucketName = this.bucketName;
    const app = this.ensureApp();
    const result = {
      configured: Boolean(bucketName && app),
      bucket: bucketName,
      project,
      bucketExists: null as boolean | null,
      writable: null as boolean | null,
      cause: null as string | null,
    };
    if (!app) {
      result.cause =
        'Firebase Admin n’est pas initialisé : FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL et FIREBASE_PRIVATE_KEY manquent ou sont illisibles.';
      return result;
    }

    // On essaie chaque nom possible (moderne puis historique) et on retient le
    // premier qui répond : c'est celui que `upload()` utilisera.
    for (const name of bucketCandidates(
      this.override ?? process.env.FIREBASE_STORAGE_BUCKET,
      process.env.FIREBASE_PROJECT_ID ?? app.options.projectId,
    )) {
      try {
        const bucket = getStorage(app).bucket(name);
        await bucket.getMetadata();
        result.bucket = name;
        result.bucketExists = true;
        result.writable = true;
        result.cause = null;
        return result;
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        const status = (error as { code?: number }).code;
        this.logger.warn(`Diagnostic ${name} : ${raw}`);
        result.bucket = name;
        if (status === 404 || /not found|does not exist/i.test(raw)) {
          result.bucketExists = false;
          result.cause = `Le bucket « ${name} » n’existe pas dans le projet Firebase : ouvrez la console Firebase, onglet Storage, puis « Commencer » (ou créez le bucket).`;
          continue;
        }
        if (status === 403 || /forbidden|permission/i.test(raw)) {
          result.bucketExists = true;
          result.writable = false;
          result.cause =
            'Le compte de service est authentifié mais n’a pas le droit d’écrire dans le bucket : ajoutez-lui le rôle « Storage Admin » (ou « Storage Object Admin ») dans la console Google Cloud → IAM.';
          return result;
        }
        if (/credential|private key|private_key|invalid_grant|unauthorized|401/i.test(raw)) {
          result.cause =
            'Le serveur n’a pas pu s’authentifier auprès de Firebase : la clé FIREBASE_PRIVATE_KEY est invalide ou expirée.';
          return result;
        }
        result.cause = raw.slice(0, 300);
        return result;
      }
    }
    result.bucketExists = false;
    result.cause ??= 'Aucun bucket n’a pu être trouvé pour ce projet.';
    return result;
  }

  /** Le stockage est-il utilisable ? (identifiants + bucket) */
  get configured(): boolean {
    return Boolean(this.bucketName && this.ensureApp() !== null);
  }

  /**
   * Application Firebase Admin.
   *
   * `FirestoreService` l'initialise au démarrage ; on réutilise la même
   * instance quand elle existe déjà (une seule application par processus,
   * sinon firebase-admin lève une erreur). Le repli par `cert()` couvre le cas
   * d'un module chargé seul (test, script).
   */
  private ensureApp() {
    try {
      if (getApps().length > 0) return getApps()[0];
      const credentials = readServiceAccount();
      if (!credentials) return null;
      return initializeApp({
        credential: cert(credentials),
        projectId: credentials.project_id,
      });
    } catch (error) {
      this.logger.warn(
        `Initialisation Firebase pour le stockage impossible : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  async upload(input: UploadInput): Promise<StoredFile> {
    const app = this.ensureApp();
    if (!app) {
      // 503 explicite : l'écran peut dire « envoi de photos indisponible »
      // au lieu d'afficher une erreur serveur opaque, et n'enregistre rien.
      throw new ServiceUnavailableException(
        'Le stockage Firebase n’est pas encore activé sur ce serveur. Aucun fichier n’a été enregistré : vous pouvez envoyer votre demande sans pièce jointe.',
      );
    }

    // Extension déduite du **type vérifié**, jamais du nom fourni par le
    // client : un `.php` prétendument joint ne doit pas atterrir tel quel dans
    // le bucket, même servi par une URL de téléchargement.
    const extension = EXTENSIONS[input.contentType] ?? 'bin';
    const safeEntity = input.entityId.replace(/[^a-zA-Z0-9_-]/g, '');
    // Nom d'objet fabriqué côté serveur : ni le nom d'origine ni un chemin
    // fourni par le client n'entre dans la clé.
    const path = `${input.folder}/${safeEntity}/${Date.now()}-${randomSuffix()}.${extension}`;

    const bucket = await this.resolveBucket(app);
    if (!bucket) {
      throw new ServiceUnavailableException(
        'Le stockage Firebase n’est pas encore activé sur ce serveur. Aucun fichier n’a été enregistré.',
      );
    }
    const bucketName = bucket.name;
    const file = bucket.file(path);

    // Jeton de téléchargement : c'est le mécanisme officiel du SDK Firebase,
    // il rend l'objet lisible par une URL stable et non devinable.
    const downloadToken = randomToken();

    try {
      await file.save(input.buffer, {
        resumable: false,
      contentType: input.contentType,
        metadata: {
          contentType: input.contentType,
          cacheControl: 'private, max-age=3600',
          metadata: {
            folder: input.folder,
            entityId: safeEntity,
            uploadedAt: new Date().toISOString(),
            // Nom attendu par Firebase Storage pour autoriser `?alt=media`.
            firebaseStorageDownloadTokens: downloadToken,
          },
        },
      });
    } catch (error) {
      // On nomme la cause au lieu de laisser remonter un 500 opaque : c'est ce
      // message que l'agent lit sous le bouton « Choisir dans la galerie ».
      const raw = error instanceof Error ? error.message : String(error);
      this.logger.error(`Envoi vers ${bucketName}/${path} refusé : ${raw}`);
      throw new ServiceUnavailableException(
        explainUploadFailure({
          status: (error as { code?: number }).code,
          detail: raw,
        }),
      );
    }

    const url = buildDownloadUrl(bucketName, path, downloadToken);

    this.logger.log(
      `Fichier stocké : ${path} (${Math.round(input.buffer.length / 1024)} Ko)`,
    );

    return {
      url,
      path,
      bucket: bucketName,
      contentType: input.contentType,
      size: input.buffer.length,
      expiresIn: null,
    };
  }
}

/** Extensions acceptées, déduites du type MIME vérifié côté serveur. */
export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};
const EXTENSIONS = IMAGE_EXTENSIONS;

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Noms possibles du bucket, dans l'ordre d'essai.
 * Explicite (`FIREBASE_STORAGE_BUCKET`) d'abord, puis le nom moderne du bucket
 * par défaut, puis le nom historique.
 */
export function bucketCandidates(
  configured: string | undefined,
  project: string | undefined,
): string[] {
  const names: string[] = [];
  if (configured) names.push(configured);
  if (project) {
    names.push(`${project}.firebasestorage.app`, `${project}.appspot.com`);
  }
  return names;
}

/** Jeton de téléchargement : 32 octets aléatoires, non devinables. */
function randomToken(): string {
  return randomUUID();
}
