import type { Metadata } from "next";
import { PageBanner } from "@/components/page-banner";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { API_URL, apiFetch } from "@/lib/api";
import { branded } from "@/lib/brand";

// Page de données : elle lit `searchParams` et interroge l'API, donc rendue à
// la requête (pas de pré-rendu statique).
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  await currentLocale();
  return {
    title: "Désinscription",
    description:
      branded("Ne plus recevoir les informations et nouveautés de NATAPHIL GLOBAL LOGISTICS."),
  };
}

/**
 * Page publique de désinscription.
 *
 * Elle n'exige aucun compte : le lien reçu par e-mail porte l'identifiant du
 * client et de la campagne. Le traitement est fait par l'API (idempotent), et
 * la page reste affichable même si le réseau est indisponible côté client.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string | string[]; campagne?: string | string[] }>;
}) {
  const params = await searchParams;
  const client = first(params.client);
  const campagne = first(params.campagne);

  // L'annuaire Vercel renvoie l'API à cette adresse : sans cette redirection,
  // un client qui ouvre `/newsletter/desinscription?client=…` lirait du JSON.
  if (!client) redirect("/");

  let status: "ok" | "missing" | "error" = "missing";

  if (client) {
    try {
      // `API_URL` (résolu par `resolveApiUrl`) : sur le serveur c'est
      // `API_PROXY_TARGET/api`, jamais l'URL Vercel figée au build — un lien
      // de désinscription ne doit pas dépendre d'une adresse morte.
      const url = new URL(`${API_URL}/newsletter/desinscription`);
      url.searchParams.set("client", client);
      if (campagne) url.searchParams.set("campagne", campagne);
      const response = await apiFetch(url, { cache: "no-store" });
      status = response.ok ? "ok" : "error";
    } catch {
      status = "error";
    }
  }

  const t = dictionary(await currentLocale()).newsletter;
  const ok = status === "ok";
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <PageBanner
          title={ok ? t.unsubscribed : t.unsubscribeFailed}
          intro={ok ? t.unsubscribedText : t.unsubscribeFailedText}
          photo="avion-chargement"
        >
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 text-sm font-semibold hover:bg-brand-light"
          >
            {t.home}
          </Link>
        </PageBanner>
      </main>
      <SiteFooter />
    </>
  );
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
