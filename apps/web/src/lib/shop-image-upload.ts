import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import { currentIdToken } from "@/lib/auth-token";
import { uploadPhoto } from "@/lib/api";

/**
 * Envoi d'une photo d'article depuis le navigateur.
 *
 * Deux chemins, dans cet ordre :
 *  1. **l'API** (`/files/photo`) : elle vérifie le type réel et la taille,
 *     range la photo et renvoie une URL signée. C'est le chemin normal, et le
 *     seul disponible quand l'équipe travaille depuis un appareil sans compte
 *     Firebase configuré côté site ;
 *  2. **Firebase Storage direct** : quand l'API répond que le stockage n'est
 *     pas activé (503), on envoie depuis le navigateur avec la session du
 *     membre du personnel. Les règles Storage réservent cette écriture au
 *     personnel connecté (`storage.rules`), et le fichier reste dans
 *     `shop/<uid>/…`.
 *
 * Le repli existe parce que les deux configurationes coexistent : un projet
 * peut avoir Firebase Authentication sans que le compte de service Storage
 * soit autorisé côté API. Dans ce cas, bloquer la publication d'un article
 * faute de photo n'aurait aucun sens.
 */
export async function uploadProductImage(file: File): Promise<string> {
  try {
    const token = await currentIdToken();
    if (!token) throw new Error("session expirée");

    const result = await uploadPhoto(file, { folder: "shop" }, { token });
    return result.url;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    const storageOff = /pas encore activé|503|Service Unavailable/i.test(message);

    if (!storageOff) throw cause;
    return uploadDirectToStorage(file);
  }
}

/** Envoi direct vers Firebase Storage, sous `shop/<uid>/<horodatage>`. */
async function uploadDirectToStorage(file: File): Promise<string> {
  if (!isFirebaseConfigured) {
    throw new Error(
      "Le stockage des photos n’est pas configuré sur le serveur, et Firebase n’est pas disponible dans ce navigateur.",
    );
  }

  const auth = getFirebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Connectez-vous pour envoyer une photo d’article.");
  }

  const bucket =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "muana-bitinda-livraison"}.firebasestorage.app`;
  const token = await user.getIdToken();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-60) || "photo.jpg";
  const path = `shop/${user.uid}/${Date.now()}-${safeName}`;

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
    throw new Error(
      "L’envoi de la photo a été refusé. Vérifiez que le stockage Firebase est activé pour ce projet.",
    );
  }

  const meta = (await response.json()) as { downloadTokens?: string };
  const download = meta.downloadTokens ? `&token=${meta.downloadTokens}` : "";
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media${download}`;
}
