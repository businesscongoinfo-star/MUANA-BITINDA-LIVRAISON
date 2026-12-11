import { PhotoPreview } from "./photo-preview";

/**
 * Banc d'essai du champ photo.
 *
 * Pourquoi cet écran : le quota Vercel empêchait de mettre en ligne la
 * correction, et l'envoi de photo ne peut se vérifier qu'en choisissant
 * vraiment un fichier. Ici, le geste est le même que dans le formulaire
 * d'expédition — photo prise ou choisie dans la galerie — mais l'appel part
 * vers la nouvelle route du site (`/api/uploads/photo`), sans exiger de
 * session : le but est de montrer que **le fichier arrive bien au stockage**
 * et qu'on obtient une URL lisible.
 *
 * Rien n'est enregistré en base : aucune expédition n'est créée.
 */

// La page lit la langue du visiteur dans le layout racine : rendu à la requête,
// sans quoi Next tente un pré-rendu qui accède aux cookies et échoue.
export const instant = false;

export default function PhotoPreviewPage() {
  return <PhotoPreview />;
}
