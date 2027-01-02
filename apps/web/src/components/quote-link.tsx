import Link from "next/link";
import type { ReactNode } from "react";
import { getSiteSettings } from "@/lib/api";

/** Lien vers la demande de devis ; disparaît quand le service est fermé. */
export async function QuoteLink({ className, children }: { className?: string; children: ReactNode }) {
  const { features } = await getSiteSettings();
  if (!features.quotes) return null;
  return (
    <Link href="/#devis" className={className}>
      {children}
    </Link>
  );
}
