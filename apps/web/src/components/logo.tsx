import Image from "next/image";

/**
 * Identité visuelle NATAPHIL GLOBAL LOGISTICS (NTP).
 *
 * - `logo.png`   : emblème complet (anneau « NATAPHIL GLOBAL LOGISTICS »,
 *   sigle NTP, vague jaune et bleue) détouré sur fond transparent ;
 * - `marque.svg` : monogramme seul — disque vert, NTP, vague — lisible dès
 *   32 px, là où l'anneau de texte du logo complet deviendrait une bouillie.
 */
const MARQUE = "/brand/marque.svg";
const LOGO = "/brand/logo.png";

/** Nom complet de la marque, tel qu'il s'écrit dans les titres et les textes. */
export const BRAND_NAME = "NATAPHIL GLOBAL LOGISTICS";
/** Sigle utilisé quand la place manque (en-tête, pied de page). */
export const BRAND_SHORT = "NATAPHIL";
/** Deuxième ligne du bloc-marque. */
export const BRAND_SUBLINE = "Global Logistics";

const SIZES = {
  xs: 32,
  sm: 36,
  md: 48,
  lg: 64,
  xl: 96,
  /** Grand affichage (section marque, page d'accueil). */
  hero: 160,
} as const;

export type LogoSize = keyof typeof SIZES;

export function Logo({
  size = "md",
  className = "",
  priority = false,
}: {
  size?: LogoSize;
  className?: string;
  priority?: boolean;
}) {
  const px = SIZES[size];
  // Le texte de l'anneau n'est net qu'à partir de 64 px.
  const complet = px >= SIZES.lg;

  return (
    <Image
      src={complet ? LOGO : MARQUE}
      alt="NATAPHIL GLOBAL LOGISTICS (NTP) — transport et logistique internationale"
      width={px}
      height={px}
      priority={priority}
      sizes={`${px}px`}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: px, height: px }}
      // Le monogramme est un SVG tracé à la main : pas de flou de redimension.
      unoptimized={!complet}
    />
  );
}

/**
 * Logo + nom en deux lignes, pour l'en-tête et le pied de page.
 *
 * « NATAPHIL » reste lisible en petits corps ; « GLOBAL LOGISTICS » passe en
 * capitales espacées sous le nom, comme sur l'anneau du logo.
 */
export function LogoLockup({
  size = "sm",
  priority = false,
  subtitle = BRAND_SUBLINE,
}: {
  size?: LogoSize;
  priority?: boolean;
  subtitle?: string;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={size} priority={priority} />
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold tracking-tight">
          {BRAND_SHORT}
        </span>
        <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
          {subtitle}
        </span>
      </span>
    </span>
  );
}
