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

/** Vrai si l'échec vient d'un stockage serveur indisponible, pas du fichier. */
function storageUnavailable(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause);
  return /pas encore activé|503|Service Unavailable|storage/i.test(message);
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
    if (
      !BROWSER_FALLBACK_FOLDERS.includes(input.folder) ||
      !storageUnavailable(cause)
    ) {
      throw cause;
    }
    return uploadDirect(file, input);
  }
}

async function uploadDirect(
  file: File,
  input: { folder: PhotoFolder; entityId?: string; caption?: string },
): Promise<UploadedPhoto> {
  if (!isFirebaseConfigured) {
    throw new Error(
      "Le stockage du serveur n'est pas encore activé, et Firebase n'est pas joignable depuis ce navigateur. Demandez à l'administration d'activer Firebase Storage.",
    );
  }

  const auth = getFirebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error(
      "Connectez-vous pour envoyer une photo : le stockage du serveur n'est pas encore activé.",
    );
  }

  const bucket =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "muana-bitinda-livraison"}.firebasestorage.app`;
  const token = await user.getIdToken();
  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-60) || "photo.jpg";
  // Même arborescence que l'API (`folder/entityId/fichier`) : une photo envoyée
  // par un chemin ou par l'autre se retrouve au même endroit.
  const scope = input.entityId ? `${input.folder}/${input.entityId}` : input.folder;
  const path = `${scope}/${Date.now()}-${safeName}`;

  const response = await fetch(
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    {
      method: "POST",
      headers: { "content-type": file.type, authorization: `Bearer ${token}` },
      body: file,
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      /403|permission/i.test(`${response.status} ${detail}`)
        ? "Le bucket de stockage refuse l'écriture : ses règles doivent autoriser le personnel connecté (dossier « shop »)."
        : "Envoi de la photo refusé par le stockage. Réessayez ; si cela persiste, l'administration doit activer Firebase Storage.",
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
