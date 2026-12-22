import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import { uploadPhoto, type UploadedPhoto } from "@/lib/api";

/**
 * Envoi d'une photo depuis le navigateur, avec repli direct vers Storage.
 *
 * Le chemin normal est l'API (`/files/photo`) : elle vérifie le type réel des
 * octets, applique un quota et renvoie une URL signée. Mais elle répond **503**
 * quand le compte de service de l'API n'est pas autorisé à écrire dans le
 * bucket — le cas de la production aujourd'hui. Un agent au guichet voyait
 * alors « L'envoi de fichiers n'est pas encore activé sur ce serveur » et ne
 * pouvait pas photographier un colis, ce qui est pourtant une preuve de dépôt.
 *
 * Le repli existe déjà pour les photos d'articles (`shop-image-upload.ts`) ;
 * il est ici étendu aux photos de colis, d'incidents, de livraisons, de
 * conteneurs et de clients. Les règles Storage réservent cette écriture au
 * personnel connecté, sous son propre identifiant, images de moins de 6 Mo.
 */

/** Dossiers acceptés par l'API, dans l'ordre où ils apparaissent dans Storage. */
export type PhotoFolder =
  | "partners"
  | "shipments"
  | "incidents"
  | "deliveries"
  | "containers"
  | "customers"
  | "shop";

export type PhotoSession = { token: string };

// `shop` est déjà couvert par le repli de la boutique : on ne le duplique pas.
const BROWSER_FALLBACK_FOLDERS: PhotoFolder[] = [
  "shipments",
  "incidents",
  "deliveries",
  "containers",
  "customers",
];

/**
 * Vrai si l'échec vient d'un stockage serveur indisponible, pas du fichier.
 *
 * On s'appuie sur le **statut** quand il existe (503 du serveur), et sur le
 * message seulement en repli : un simple mot « storage » dans une phrase ne
 * doit pas déclencher le repli direct, sinon une photo refusée pour son format
 * partait tout de même vers le bucket.
 */
function storageUnavailable(cause: unknown): boolean {
  if (typeof cause === "object" && cause !== null && "status" in cause) {
    return Number((cause as { status: unknown }).status) === 503;
  }
  const message = cause instanceof Error ? cause.message : String(cause);
  return /n’est pas activé|n'est pas activé|503|Service Unavailable/i.test(message);
}

/**
 * Envoie une photo et renvoie ce que l'API renvoie (URL, taille, type).
 *
 * En repli, la taille et le type sont repris du fichier : le bucket n'a pas
 * été traversé par l'API, mais l'écran n'a besoin que de cela pour afficher
 * la vignette et confirmer l'envoi.
 */
export async function uploadPhotoResilient(
  file: File,
  input: { folder: PhotoFolder; entityId?: string; caption?: string },
  session: PhotoSession,
): Promise<UploadedPhoto> {
  try {
    return await uploadPhoto(file, input, session);
  } catch (cause) {
    // Un refus net du serveur (format, taille, droits) ne doit pas être
    // contourné : on le laisse remonter **avec son message**.
    if (!storageUnavailable(cause)) {
      throw new UploadError(explainFailure(cause));
    }

    // 1. Relais du site : la route `/api/uploads/photo` écrit directement
    //    dans le stockage avec une clé serveur. C'est le chemin qui marche en
    //    production, l'API n'ayant aucun bucket Firebase.
    const viaSite = await uploadThroughSite(file, input);
    if (viaSite) return viaSite;

    // 2. Dernier recours : envoi direct depuis le navigateur (Firebase).
    if (!BROWSER_FALLBACK_FOLDERS.includes(input.folder)) {
      throw new UploadError(explainFailure(cause));
    }
    return uploadDirect(file, input);
  }
}

/**
 * Envoi par la route du site (`POST /api/uploads/photo`).
 *
 * Renvoie `null` quand la route n'existe pas ou n'est pas configurée : on
 * laisse alors la main au repli Firebase, qui reste le dernier filet.
 * Un refus du stockage (droits, format) remonte avec son message, jamais
 * masqué.
 */
async function uploadThroughSite(
  file: File,
  input: { folder: PhotoFolder; entityId?: string; caption?: string },
): Promise<UploadedPhoto | null> {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", input.folder);
  if (input.entityId) form.append("entityId", input.entityId);

  let response: Response;
  try {
    response = await fetch("/api/uploads/photo", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return null;
  }
  // 404/405 : route absente de ce déploiement ; 503 : stockage non configuré
  // côté site. Dans les deux cas, on tente autre chose.
  if (response.status === 404 || response.status === 405 || response.status === 503) {
    return null;
  }

  const body = (await response.json().catch(() => ({}))) as Partial<UploadedPhoto> & {
    message?: string;
  };
  if (!response.ok) {
    throw new UploadError(
      body.message ?? `Envoi de la photo refusé (${response.status}). Réessayez.`,
    );
  }
  if (!body.url) return null;

  return {
    url: body.url,
    path: body.path ?? "",
    bucket: body.bucket ?? "",
    contentType: body.contentType ?? file.type,
    size: body.size ?? file.size,
    expiresIn: null,
    caption: input.caption ?? null,
  };
}

/**
 * Erreur d'envoi lisible par l'écran.
 *
 * Le formulaire affichait « Vérifiez la connexion et réessayez » pour *toutes*
 * les causes : fichier trop lourd (413 renvoyé par le proxy Vercel avant même
 * d'atteindre l'API), session expirée, bucket absent. Le type dédié porte le
 * message à afficher et évite qu'il soit remplacé par un texte générique.
 */
export class UploadError extends Error {}

function explainFailure(cause: unknown): string {
  const status =
    typeof cause === "object" && cause !== null && "status" in cause
      ? Number((cause as { status: unknown }).status)
      : 0;
  const message = cause instanceof Error ? cause.message : "";

  if (status === 413 || /payload too large|entity too large|trop lourd/i.test(message)) {
    return "Photo trop lourde pour le serveur (6 Mo). Reprenez la photo : elle sera réduite automatiquement, ou choisissez-en une plus légère.";
  }
  if (status === 401 || status === 403 || /401|403|unauthorized|forbidden/i.test(message)) {
    return message && !/^Erreur 40[13]$/.test(message)
      ? message
      : "Votre session a expiré : reconnectez-vous, puis renvoyez la photo.";
  }
  if (status === 502 || status === 504 || /network|fetch failed|timeout/i.test(message)) {
    return "Le serveur ou le stockage n’a pas répondu. Vérifiez la connexion et réessayez : la photo n’a pas été perdue.";
  }
  // Message du serveur s'il en donne un (il nomme maintenant la cause).
  return message || "Envoi de la photo impossible : vérifiez la connexion et réessayez.";
}

async function uploadDirect(
  file: File,
  input: { folder: PhotoFolder; entityId?: string; caption?: string },
): Promise<UploadedPhoto> {
  if (!isFirebaseConfigured) {
    throw new UploadError(
      "Le serveur n'arrive pas à écrire dans le stockage, et Firebase n'est pas configuré dans ce navigateur : l'administration doit activer Firebase Storage.",
    );
  }

  const auth = getFirebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new UploadError(
      "Votre session Firebase a expiré : reconnectez-vous, puis renvoyez la photo.",
    );
  }

  const bucket =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "muana-bitinda-livraison"}.firebasestorage.app`;
  const token = await user.getIdToken();
  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-60) || "photo.jpg";
  // Arborescence **imposée par les règles Storage** : `dossier/<uid>/fichier`.
  // Le repli écrivait `shipments/<identifiant de colis>/…`, et les règles
  // exigeaient que le deuxième segment soit l'identifiant de l'agent : toute
  // photo de colis était donc refusée en 403, ce qui ramenait l'agent au
  // message d'erreur alors que le stockage, lui, fonctionnait.
  //
  // Le colis n'ajoute donc **pas** de segment : il est préfixé au nom du
  // fichier. Trois niveaux exactement, ce qui satisfait aussi bien la règle
  // déjà en production que la règle élargie du dépôt — la photo part sans
  // attendre un déploiement des règles.
  const scope = (input.entityId ?? "draft").replace(/[^a-zA-Z0-9-]/g, "");
  const path = `${input.folder}/${user.uid}/${scope}-${Date.now()}-${safeName}`;

  const response = await fetch(
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    {
      method: "POST",
      headers: { "content-type": file.type, authorization: `Bearer ${token}` },
      body: file,
      signal: AbortSignal.timeout(90_000),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 403) {
      throw new UploadError(
        "Le stockage Firebase refuse l'écriture : les règles du bucket doivent autoriser le personnel connecté à écrire sous son propre identifiant. Prévenez l'administration (Storage → Règles).",
      );
    }
    if (response.status === 404) {
      throw new UploadError(
        "Le bucket Firebase est introuvable : l'administration doit vérifier son nom (console Firebase → Storage).",
      );
    }
    throw new UploadError(
      `Envoi direct au stockage refusé (${response.status}). ${
        detail.slice(0, 160) || "Réessayez ; si cela persiste, prévenez l'administration."
      }`,
    );
  }

  const meta = (await response.json().catch(() => ({}))) as {
    downloadTokens?: string;
  };
  const download = meta.downloadTokens ? `&token=${meta.downloadTokens}` : "";
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media${download}`;
  return {
    url,
    path,
    bucket,
    contentType: file.type,
    size: file.size,
    // L'URL porte le jeton de téléchargement du Storage : elle ne périme pas.
    expiresIn: null,
    caption: input.caption ?? null,
  };
}
