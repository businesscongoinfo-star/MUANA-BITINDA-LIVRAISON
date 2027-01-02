import Image from "next/image";
import { brand, brandRest, logoUrl } from "@/lib/brand";

/**
 * Identité visuelle NATAPHIL GLOBAL LOGISTICS (NTP).
 *
 * - `logo.png`   : emblème complet (anneau « NATAPHIL GLOBAL LOGISTICS »,
 *   sigle NTP, vague jaune et bleue) détouré sur fond transparent ;
 * - `marque.svg` : monogramme seul — disque vert, NTP, vague — lisible dès
 *   32 px, là où l'anneau de texte du logo complet deviendrait une bouillie.
 *
 * Un logo enregistré dans l'espace administrateur remplace les deux.
 */
const MARQUE = "/brand/marque.svg";
const LOGO = "/brand/logo.png";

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
  const custom = logoUrl();

  return (
    <Image
      src={custom ?? (complet ? LOGO : MARQUE)}
      alt={brand().name}
      width={px}
      height={px}
      priority={priority}
      sizes={`${px}px`}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: px, height: px }}
      // Le monogramme est un SVG tracé à la main : pas de flou de redimension.
      unoptimized={!complet || custom !== null}
    />
  );
}

/**
 * Logo + nom en deux lignes, pour l'en-tête et le pied de page.
 *
 * Le nom court reste lisible en petits corps ; la fin du nom complet passe
 * dessous, plus discrète.
 */
export function LogoLockup({
  size = "sm",
  priority = false,
  subtitle = brandRest(),
  tone = "auto",
}: {
  size?: LogoSize;
  priority?: boolean;
  subtitle?: string;
  /** `dark` : posé sur une plaque sombre, quel que soit le thème. */
  tone?: "auto" | "dark";
}) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={size} priority={priority} />
      <span className="flex flex-col leading-tight">
        <span className="text-base font-bold tracking-tight">
          {brand().short}
        </span>{" "}
        {subtitle && <span className={`text-xs ${tone === "dark" ? "text-white/75" : "text-muted"}`}>{subtitle}</span>}
      </span>
    </span>
  );
}
