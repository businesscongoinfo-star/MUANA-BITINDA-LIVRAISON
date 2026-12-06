import Image from "next/image";

/**
 * Photographies de la page publique.
 *
 * Elles vivent dans `public/photos` et sont servies par `next/image`
 * (formats modernes, redimensionnement, chargement différé). Chaque photo
 * porte un texte alternatif descriptif : ce sont des images de contenu, pas
 * des décors.
 */

export type PhotoName =
  | "hero-fret"
  | "port-conteneurs"
  | "entrepot-colis"
  | "camion-livraison"
  | "fret-aerien"
  | "marque-atelier"
  | "agence-brazzaville";

type PhotoMeta = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export const PHOTOS: Record<PhotoName, PhotoMeta> = {
  "hero-fret": {
    src: "/photos/hero-fret.jpg",
    alt: "Chargement de palettes de fret dans la soute d’un avion-cargo au coucher du soleil",
    width: 1408,
    height: 768,
  },
  "port-conteneurs": {
    src: "/photos/port-conteneurs.jpg",
    alt: "Terminal portuaire vu du ciel : portiques et rangées de conteneurs prêts à embarquer",
    width: 1408,
    height: 768,
  },
  "entrepot-colis": {
    src: "/photos/entrepot-colis.jpg",
    alt: "Agent logistique scannant l’étiquette d’un colis dans un entrepôt de groupage",
    width: 1408,
    height: 768,
  },
  "camion-livraison": {
    src: "/photos/camion-livraison.jpg",
    alt: "Remise d’un colis à une cliente devant un camion de livraison, dans une rue commerçante",
    width: 1408,
    height: 768,
  },
  "fret-aerien": {
    src: "/photos/fret-aerien.jpg",
    alt: "Avion-cargo porte avant ouverte, conteneurs aériens alignés sur le tarmac",
    width: 1408,
    height: 768,
  },
  "agence-brazzaville": {
    src: "/photos/agence-brazzaville.jpg",
    alt: "Agente pesant un colis au comptoir de l’agence de Brazzaville, devant les rayonnages de colis en attente",
    width: 1408,
    height: 768,
  },
  "marque-atelier": {
    src: "/photos/marque-atelier.jpg",
    alt: "Deux membres de l’équipe consultant un manifeste d’expédition dans le bureau de l’entrepôt",
    width: 1408,
    height: 768,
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
