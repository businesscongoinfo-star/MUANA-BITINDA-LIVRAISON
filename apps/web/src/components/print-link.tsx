import Link from "next/link";
import { IconPrinter } from "@/components/icons";
import { ghost } from "@/app/fournisseur/styles";

/**
 * Ouvre le document et lance l'impression.
 *
 * `prefetch` coupé : préparer un rapport relit des centaines de fiches, on ne
 * le fait qu'au clic.
 */
export function PrintLink({
  href,
  params = {},
  className = ghost,
  children,
}: {
  href: string;
  /** Filtres de l'écran : le document imprime ce que l'on voit. */
  params?: Record<string, string | undefined>;
  className?: string;
  children: React.ReactNode;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  query.set("imprimer", "1");
  return (
    <Link href={`${href}?${query}`} prefetch={false} className={className}>
      <IconPrinter className="size-5" />
      {children}
    </Link>
  );
}
