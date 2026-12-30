/** Logo d'une boutique, ou son initiale. */
export function VendorMark({
  name,
  logoUrl,
  className = "size-12 text-lg",
}: {
  name: string;
  logoUrl?: string | null;
  className?: string;
}) {
  return logoUrl ? (
    // Hébergement quelconque : `img` évite de déclarer chaque domaine.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      loading="lazy"
      className={`${className} shrink-0 rounded-lg border border-line bg-surface object-cover`}
    />
  ) : (
    <span
      aria-hidden
      className={`${className} grid shrink-0 place-items-center rounded-lg bg-surface-2 font-bold`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
