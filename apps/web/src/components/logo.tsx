import Image from "next/image";

/**
 * Identité visuelle Muana Bitinda Logistique.
 *
 * - `marque.svg`  : monogramme (cube jaune sur carré vert) — net à toutes les
 *   tailles, utilisé sous 64 px là où le logo complet serait illisible ;
 * - `logo.png`    : logo complet détouré (fond transparent), à partir de 64 px.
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
  const complet = px >= SIZES.lg;

  return (
    <Image
      src={complet ? LOGO : MARQUE}
      alt="Muana Bitinda Logistique — stockage, préparation, livraison, distribution"
      width={px}
      height={px}
      priority={priority}
      sizes={`${px}px`}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: px, height: px }}
    />
  );
}

/** Logo + nom en deux lignes, pour l'en-tête et le pied de page. */
export function LogoLockup({
  size = "sm",
  priority = false,
  subtitle = "Logistique",
}: {
  size?: LogoSize;
  priority?: boolean;
  subtitle?: string;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={size} priority={priority} />
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold tracking-tight">Muana Bitinda</span>
        <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
          {subtitle}
        </span>
      </span>
    </span>
  );
}
