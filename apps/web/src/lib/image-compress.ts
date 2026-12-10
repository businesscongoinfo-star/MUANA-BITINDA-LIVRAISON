/**
 * Réduction d'une photo avant envoi.
 *
 * Pourquoi côté navigateur : une photo de téléphone récent pèse 4 à 12 Mo.
 * Sur le réseau d'un guichet, l'envoi expire ou dépasse la limite du serveur,
 * et l'agent voit « envoi impossible » alors que la photo est parfaitement
 * valide. On redimensionne donc **dans l'appareil**, avant le réseau.
 *
 * Deux contraintes ont guidé le code :
 *
 *  - **Aucune dépendance** : `createImageBitmap` et `<canvas>` suffisent, et
 *    évitent d'ajouter un paquet de plusieurs centaines de kilo-octets à une
 *    application utilisée sur téléphone.
 *  - **On ne bloque jamais l'envoi.** Si le navigateur ne sait pas décoder le
 *    format (HEIC sur certains Android, par exemple), on rend le fichier
 *    d'origine : mieux vaut un envoi lourd qu'un envoi refusé.
 */

/** Côté le plus long de l'image après réduction. */
const MAX_EDGE = 1600;

/** Qualité JPEG : très lisible pour une preuve de dépôt, ~200–400 Ko. */
const QUALITY = 0.82;

/** En dessous de cette taille, inutile de recompresser : on ne gagne rien. */
const SKIP_BELOW_BYTES = 400 * 1024;

export type CompressedImage = {
  file: File;
  /** Vrai si le fichier a réellement été réduit. */
  compressed: boolean;
  /** Taille d'origine, pour l'information affichée à l'agent. */
  originalSize: number;
};

function extensionFor(type: string): string {
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return "jpg";
}

/**
 * Réduit une image et la renvoie prête à l'envoi.
 *
 * Le type de sortie suit l'entrée quand le navigateur sait l'encoder ; sinon
 * on retombe sur JPEG, accepté partout. Le nom d'origine est conservé (avec la
 * bonne extension) : c'est lui qui s'affiche dans le récapitulatif.
 */
export async function compressImage(file: File): Promise<CompressedImage> {
  const untouched: CompressedImage = {
    file,
    compressed: false,
    originalSize: file.size,
  };

  if (typeof document === "undefined") return untouched;
  if (!file.type.startsWith("image/")) return untouched;
  // Les images vectorielles ne se redimensionnent pas par canvas sans perte.
  if (file.type === "image/svg+xml") return untouched;
  if (file.size <= SKIP_BELOW_BYTES) return untouched;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close?.();
      return untouched;
    }

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY),
    );

    // Un encodage raté ou plus lourd que l'original ne sert à rien.
    if (!blob || blob.size >= file.size) return untouched;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    const reduced = new File(
      [blob],
      `${baseName}.${extensionFor(blob.type)}`,
      { type: blob.type || "image/jpeg", lastModified: file.lastModified },
    );

    return { file: reduced, compressed: true, originalSize: file.size };
  } catch {
    // Format non décodable par ce navigateur : on laisse passer l'original.
    return untouched;
  }
}

/** Taille lisible pour un message (« 1,8 Mo »). */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}
