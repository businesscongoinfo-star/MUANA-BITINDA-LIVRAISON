import Image from "next/image";

/**
 * Photographies de la page publique.
 *
 * Elles vivent dans `public/photos` et sont servies par `next/image`
 * (formats modernes, redimensionnement, chargement différé). Chaque photo
 * porte un texte alternatif descriptif : ce sont des images de contenu, pas
 * des décors.
 *
 * Uniquement de vraies prises de vue (ni dessin, ni image générée), sous licence
 * Pexels : usage commercial libre, sans mention obligatoire. Les personnes
 * photographiées ne sont pas présentées comme l'équipe ou les clients.
 */

export type PhotoName =
  | "terminal-conteneurs"
  | "route-conteneurs"
  | "avion-chargement"
  | "livraison-colis"
  | "livraison-moto"
  | "magasinier-cartons"
  | "reunion-travail"
  | "boutique-wax";

type PhotoMeta = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export const PHOTOS: Record<PhotoName, PhotoMeta> = {
  // pexels.com/photo/6572534
  "terminal-conteneurs": {
    src: "/photos/terminal-conteneurs.jpg",
    alt: "Terminal à conteneurs vu du ciel : portiques, navire à quai et rangées de conteneurs",
    width: 2000,
    height: 1124,
  },
  // pexels.com/photo/14005602
  "route-conteneurs": {
    src: "/photos/route-conteneurs.jpg",
    alt: "Camion transportant deux conteneurs sur une autoroute en Afrique du Sud",
    width: 1600,
    height: 1067,
  },
  // pexels.com/photo/9749472
  "avion-chargement": {
    src: "/photos/avion-chargement.jpg",
    alt: "Palettes de fret chargées dans la soute d’un avion de ligne sur le tarmac",
    width: 1600,
    height: 1200,
  },
  // pexels.com/photo/7363098
  "livraison-colis": {
    src: "/photos/livraison-colis.jpg",
    alt: "Livreur souriant, un carton dans les bras, devant sa camionnette",
    width: 1600,
    height: 1067,
  },
  // pexels.com/photo/30661401
  "livraison-moto": {
    src: "/photos/livraison-moto.jpg",
    alt: "Moto chargée d’une caisse de livraison dans une rue de Nairobi",
    width: 1600,
    height: 1081,
  },
  // pexels.com/photo/8069548
  "magasinier-cartons": {
    src: "/photos/magasinier-cartons.jpg",
    alt: "Magasinier en gilet de sécurité portant un carton devant des piles de marchandises",
    width: 1600,
    height: 1107,
  },
  // pexels.com/photo/9301197
  "reunion-travail": {
    src: "/photos/reunion-travail.jpg",
    alt: "Quatre collègues réunis autour d’un ordinateur portable",
    width: 1400,
    height: 1155,
  },
  // pexels.com/photo/8655018
  "boutique-wax": {
    src: "/photos/boutique-wax.jpg",
    alt: "Commerçante rangeant des tissus wax sur son étal à Cotonou",
    width: 1600,
    height: 1067,
  },
};

export function Photo({
  name,
  className = "",
  sizes = "(min-width: 1024px) 50vw, 100vw",
  priority = false,
  /** Habillage : arrondi et cadre appliqués au conteneur, pas à l'image. */
  rounded = "rounded-3xl",
  overlay = false,
  overlayClassName = "",
  children,
}: {
  name: PhotoName;
  className?: string;
  sizes?: string;
  priority?: boolean;
  rounded?: string;
  /** Voile dégradé par-dessus la photo (lisibilité d'un texte incrusté). */
  overlay?: boolean;
  overlayClassName?: string;
  children?: React.ReactNode;
}) {
  const photo = PHOTOS[name];

  return (
    <div
      className={`relative isolate overflow-hidden bg-brand-dark/10 ${rounded} ${className}`}
    >
      <Image
        src={photo.src}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        sizes={sizes}
        priority={priority}
        className="h-full w-full object-cover"
      />
      {overlay && (
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-tr from-brand-dark/80 via-brand-dark/35 to-transparent ${overlayClassName}`}
        />
      )}
      {children}
    </div>
  );
}
