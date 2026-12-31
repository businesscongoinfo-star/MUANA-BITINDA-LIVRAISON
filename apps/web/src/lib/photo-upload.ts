import { uploadPhoto, type UploadedPhoto } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { compressImage, type CompressedImage } from "@/lib/image-compress";

/**
 * Envoi d'une photo depuis le navigateur : réduite, puis confiée à l'API.
 *
 * Un seul chemin, volontairement. L'API vérifie qui envoie, le dossier permis,
 * le type réel des octets et le quota. Les anciens replis (route du site sans
 * contrôle de session, écriture directe dans Firebase) contournaient tout cela.
 */

/** Plafond de l'API, vérifié **après** réduction. */
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

/** Erreur d'envoi dont le message est écrit pour la personne à l'écran. */
export class UploadError extends Error {}

export async function sendPhoto(
  file: File,
  input: Parameters<typeof uploadPhoto>[1],
): Promise<UploadedPhoto & Pick<CompressedImage, "compressed" | "originalSize">> {
  const { file: payload, compressed, originalSize } = await compressImage(file);
  if (payload.size > MAX_PHOTO_BYTES) {
    throw new UploadError(
      `« ${file.name} » dépasse 6 Mo et n’a pas pu être réduite : choisissez une photo plus légère.`,
    );
  }

  const token = await currentIdToken();
  if (!token) {
    throw new UploadError("Session expirée : reconnectez-vous avant d’envoyer la photo.");
  }

  try {
    const stored = await uploadPhoto(payload, input, { token });
    return { ...stored, compressed, originalSize };
  } catch (cause) {
    throw new UploadError(explainFailure(cause));
  }
}

function explainFailure(cause: unknown): string {
  const status =
    typeof cause === "object" && cause !== null && "status" in cause
      ? Number((cause as { status: unknown }).status)
      : 0;
  const message = cause instanceof Error ? cause.message : "";

  if (status === 413) {
    return "Photo trop lourde pour le serveur (6 Mo). Choisissez-en une plus légère.";
  }
  if ((status === 401 || status === 403) && (!message || /^Erreur 40[13]$/.test(message))) {
    return "Votre session a expiré : reconnectez-vous, puis renvoyez la photo.";
  }
  if (status === 502 || status === 504 || /network|fetch failed|timeout/i.test(message)) {
    return "Le serveur ou le stockage n’a pas répondu. Vérifiez la connexion et réessayez.";
  }
  return message || "Envoi de la photo impossible : vérifiez la connexion et réessayez.";
}
