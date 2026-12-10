import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { decodeSessionUser } from "@/lib/firebase-session";
import { readSession } from "@/lib/server-api";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/**
 * Coquille de l'espace fournisseur.
 *
 * Volontairement distinct de `/admin` : un fournisseur n'est pas un membre du
 * personnel, il n'a aucune permission de l'entreprise et ne doit donc pas
 * voir le menu d'administration. Seule une session vérifiée ouvre la porte —
 * le contrôle fin (possède-t-il une boutique ?) est fait par chaque page, à
 * partir de l'API.
 */
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  const user = decodeSessionUser(session.token);
  // Un fournisseur n'est pas un membre du personnel : l'onglet « personnel »
  // annoncerait un accès réservé à l'équipe et le laisserait dehors. Il
  // s'inscrit comme client de la boutique (compte Firebase ordinaire), puis
  // ouvre sa boutique depuis cet espace.
  if (!user) redirect("/login?espace=client&next=/fournisseur");

  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              {t.vendorShop}
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
              {t.vendorsTitle}
            </h1>
          </div>
          <nav className="flex flex-wrap gap-2 text-xs">
            <Link
              href="/fournisseur"
              className="rounded-lg border border-line bg-surface px-3 py-1.5 font-medium hover:border-brand/40"
            >
              {t.vendorShop}
            </Link>
            <Link
              href="/boutique"
              className="rounded-lg border border-line bg-surface px-3 py-1.5 font-medium hover:border-brand/40"
            >
              {t.title}
            </Link>
          </nav>
        </div>
        {children}
      </main>
      <SiteFooter compact />
    </>
  );
}
