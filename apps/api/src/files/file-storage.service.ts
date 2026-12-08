import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { readServiceAccount } from '../firebase/credentials.js';

/**
 * Stockage des photos et pièces jointes (Firebase Storage).
 *
 * Pourquoi un service dédié plutôt qu'une URL saisie à la main : une adresse
 * collée dans un formulaire est un lien mort dès que l'hébergeur d'images la
 * supprime, et l'agent au guichet n'a aucun moyen de la vérifier. Ici, la photo
 * est **envoyée par le navigateur** (appareil photo du téléphone ou galerie),
 * vérifiée côté serveur, puis relue par une URL signée de notre propre bucket.
 *
 * Trois garde-fous :
 *  - type MIME sur liste blanche et taille bornée (voir `files.service.ts`) ;
 *  - le nom d'objet est **construit par le serveur** (dossier, identifiant,
 *    extension), jamais repris du client : aucune traversée de chemin possible ;
 *  - les URL renvoyées sont signées et expirent, donc une photo de colis ne
 *    circule pas comme un lien public permanent.
 *
 * Si Firebase Storage n'est pas configuré, `upload` échoue avec un message
 * clair : l'application ne prétend jamais avoir enregistré une photo qu'elle
 * n'a pas pu stocker.
 */
export type StoredFile = {
  /** URL signée, à enregistrer dans le dossier (`photoUrl`). */
  url: string;
  /** Chemin dans le bucket, pour pouvoir renvoyer une URL plus tard. */
  path: string;
  bucket: string;
  contentType: string;
  size: number;
  /** Durée de validité de l'URL signée, en secondes. */
  expiresIn: number;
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

/** Durée de vie de l'URL signée : 7 jours, renouvelable à la lecture. */
const SIGNED_URL_SECONDS = 7 * 24 * 3600;

@Injectable()
export class FileStorageService {
  private readonly logger = new Logger('FileStorage');

  /** Bucket configuré (`FIREBASE_STORAGE_BUCKET`), sinon celui du projet. */
  get bucketName(): string | null {
    const configured = process.env.FIREBASE_STORAGE_BUCKET ?? null;
    if (configured) return configured;
    const project = process.env.FIREBASE_PROJECT_ID ?? null;
    if (project) return `${project}.firebasestorage.app`;
    return null;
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
    const bucketName = this.bucketName;
    if (!bucketName || !this.ensureApp()) {
      // 503 explicite : l'écran peut dire « envoi de photos indisponible »
      // au lieu d'afficher une erreur serveur opaque, et n'enregistre rien.
      throw new ServiceUnavailableException(
        'Stockage des photos non configuré sur ce serveur (FIREBASE_STORAGE_BUCKET). Aucune photo n’a été enregistrée.',
      );
    }

    // Extension déduite du **type vérifié**, jamais du nom fourni par le
    // client : un `.php` prétendument joint ne doit pas atterrir tel quel dans
    // le bucket, même servi par un URL signée.
    const extension = EXTENSIONS[input.contentType] ?? 'bin';
    const safeEntity = input.entityId.replace(/[^a-zA-Z0-9_-]/g, '');
    // Nom d'objet fabriqué côté serveur : ni le nom d'origine ni un chemin
    // fourni par le client n'entre dans la clé.
    const path = `${input.folder}/${safeEntity}/${Date.now()}-${randomSuffix()}.${extension}`;

    const bucket = getStorage().bucket(bucketName);
    const file = bucket.file(path);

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
        },
      },
    });

    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + SIGNED_URL_SECONDS * 1000,
    });

    this.logger.log(
      `Fichier stocké : ${path} (${Math.round(input.buffer.length / 1024)} Ko)`,
    );

    return {
      url,
      path,
      bucket: bucketName,
      contentType: input.contentType,
      size: input.buffer.length,
      expiresIn: SIGNED_URL_SECONDS,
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
