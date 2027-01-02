/**
 * Photographies de la page publique.
 *
 * Elles vivent dans `public/photos`, déjà réduites en WebP à trois largeurs :
 * l'optimiseur de Next mettait une à deux secondes par image sur notre
 * hébergement. Chaque photo porte un texte alternatif descriptif : ce sont des
 * images de contenu, pas des décors.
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
  alt: string;
  width: number;
  height: number;
};

const PHOTOS: Record<PhotoName, PhotoMeta> = {
  // pexels.com/photo/6572534
  "terminal-conteneurs": {
    alt: "Terminal à conteneurs vu du ciel : portiques, navire à quai et rangées de conteneurs",
    width: 2000,
    height: 1124,
  },
  // pexels.com/photo/14005602
  "route-conteneurs": {
    alt: "Camion transportant deux conteneurs sur une autoroute en Afrique du Sud",
    width: 1600,
    height: 1067,
  },
  // pexels.com/photo/9749472
  "avion-chargement": {
    alt: "Palettes de fret chargées dans la soute d’un avion de ligne sur le tarmac",
    width: 1600,
    height: 1200,
  },
  // pexels.com/photo/7363098
  "livraison-colis": {
    alt: "Livreur souriant, un carton dans les bras, devant sa camionnette",
    width: 1600,
    height: 1067,
  },
  // pexels.com/photo/30661401
  "livraison-moto": {
    alt: "Moto chargée d’une caisse de livraison dans une rue de Nairobi",
    width: 1600,
    height: 1081,
  },
  // pexels.com/photo/8069548
  "magasinier-cartons": {
    alt: "Magasinier en gilet de sécurité portant un carton devant des piles de marchandises",
    width: 1600,
    height: 1107,
  },
  // pexels.com/photo/9301197
  "reunion-travail": {
    alt: "Quatre collègues réunis autour d’un ordinateur portable",
    width: 1400,
    height: 1155,
  },
  // pexels.com/photo/8655018
  "boutique-wax": {
    alt: "Commerçante rangeant des tissus wax sur son étal à Cotonou",
    width: 1600,
    height: 1067,
  },
};

const WIDTHS = [640, 1080, 1600];
const file = (name: PhotoName, width: number) => `/photos/${name}-${width}.webp`;

/** L'image seule : le navigateur choisit la largeur qui lui suffit. */
export function PhotoImage({ name, sizes, priority = false, decorative = false, className }: {
  name: PhotoName;
  sizes: string;
  /** Visible à l'ouverture de la page. */
  priority?: boolean;
  /** Fond d'un titre : rien à décrire. */
  decorative?: boolean;
  className?: string;
}) {
  const { alt, width, height } = PHOTOS[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichiers déjà optimisés
    <img
      src={file(name, 1080)}
      srcSet={WIDTHS.map((size) => `${file(name, size)} ${size}w`).join(", ")}
      sizes={sizes}
      alt={decorative ? "" : alt}
      width={width}
      height={height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}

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
  return (
    <div
      className={`relative isolate overflow-hidden bg-brand-dark/10 ${rounded} ${className}`}
    >
      <PhotoImage name={name} sizes={sizes} priority={priority} className="h-full w-full object-cover" />
      {overlay && (
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-tr from-brand-dark/80 via-brand-dark/35 to-transparent ${overlayClassName}`}
        />
      )}
      {children}
    </div>
  );
}
