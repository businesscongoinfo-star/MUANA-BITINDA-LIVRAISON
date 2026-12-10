import type { Metadata } from "next";
import Link from "next/link";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

// Page rendue à la demande : elle lit la langue dans le cookie, donc elle ne
// peut pas être figée au moment de la construction.
export const instant = false;

export const metadata: Metadata = {
  title: "Hors connexion",
  robots: { index: false, follow: false },
};

/**
 * Page de secours du service worker.
 *
 * Elle est mise en cache à l'installation : c'est la seule page garantie
 * disponible quand le réseau a disparu et que la page demandée n'a jamais été
 * visitée. Elle ne promet rien d'autre que ce qui est vrai — les pages déjà
 * ouvertes restent consultables, le reste attendra le réseau.
 *
 * Pas de `next/image` ni d'appel API ici : chaque dépendance serait une raison
 * de plus pour que cette page ne s'affiche pas hors connexion.
 */
export default async function OfflinePage() {
  const locale = await currentLocale();
  const t = dictionary(locale);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-lg font-semibold tracking-tight">NATAPHIL</p>
      <p className="text-[11px] uppercase tracking-[0.25em] text-muted">
        Global logistics
      </p>

      <p className="mt-8 text-xs font-semibold uppercase tracking-wider text-brand">
        {t.shop.offline}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{t.offline.title}</h1>
      <p className="mt-3 text-sm text-muted">{t.offline.text}</p>
      <p className="mt-2 text-xs text-muted">{t.shop.deviceNotice}</p>

      <p className="mt-6 text-[11px] font-medium uppercase tracking-wider text-muted">
        {t.offline.also}
      </p>
      <ul className="mt-2 space-y-2 text-sm">
        <li>
          <Link href="/suivi" className="text-brand-dark underline">
            {t.nav.track}
          </Link>
        </li>
        <li>
          <Link href="/boutique" className="text-brand-dark underline">
            {t.nav.shop}
          </Link>
        </li>
        <li>
          <Link href="/" className="text-brand-dark underline">
            {t.offline.home}
          </Link>
        </li>
      </ul>
    </main>
  );
}
