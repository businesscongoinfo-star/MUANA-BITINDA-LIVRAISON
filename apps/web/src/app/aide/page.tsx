import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { AssistantDock, AssistantPanel } from "@/components/assistant-panel";
import { getPublicFaq, getSiteSettings, postalAddress } from "@/lib/api";
import { PHONE_DISPLAY, telHref, whatsappHref } from "@/lib/contact";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary, type Dictionary } from "@/lib/i18n";

export const instant = false;

export const metadata: Metadata = {
  title: "Aide · Help · Ajuda",
  description:
    "Suivre un colis, préparer un envoi, comprendre les délais, joindre le support : toutes les réponses. Track a parcel, plan a shipment, understand lead times, reach support.",
};

/**
 * Questions de référence, en français.
 *
 * Elles ne servent que de repli quand l'API ne répond pas : la FAQ publiée
 * depuis l'administration reste prioritaire. Le repli est volontairement dans
 * une seule langue — mieux vaut une réponse française qu'une page vide.
 */
/** Repli quand l’API ne répond pas : les mêmes questions, dans la langue du
 * visiteur (voir `dictionary().faqFallback`). */
const fallbackFaq = (t: Dictionary) =>
  t.faqFallback.map((entry) => ({ ...entry }));

export default async function HelpPage() {
  const site = await getSiteSettings();
  const locale = await currentLocale(site.defaultLocale);
  const t = dictionary(locale);
  const FAQ = fallbackFaq(t);

  // La FAQ vient de l'administration : une question ajoutée ou retirée dans le
  // tableau de bord apparaît ici sans redéploiement. En cas d'indisponibilité
  // de l'API, les huit questions de référence ci-dessus restent affichées.
  let faq = FAQ;
  try {
    const published = await getPublicFaq(locale);
    if (published.length > 0) {
      faq = published.map((entry) => ({
        question: entry.question,
        answer: entry.answer,
      }));
    }
  } catch {
    faq = FAQ;
  }

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">
        {t.helpPage.eyebrow}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        {t.helpPage.title}
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
        {/* Le créneau d'ouverture vient des Réglages : le gabarit traduit le
            place en phrase, sinon « {hours} » s'affichait tel quel. */}
        {t.helpPage.intro.replace("{hours}", site.hours.toLowerCase())}
      </p>

      {/* L'assistant d'abord : beaucoup de questions trouvent leur réponse
          sans attendre un agent, et le ticket reste à un clic. */}
      <div className="mt-6">
        <AssistantPanel locale={locale} />
      </div>

      <h2 className="mt-8 text-sm font-semibold">{t.helpPage.officesTitle}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {/* Un bloc par bureau : le client appelle le numéro le plus proche, et
            le nombre de bureaux n'est pas limité. */}
        {site.contacts.map((entry, index) => (
          <a
            key={`${entry.label}-${index}`}
            href={telHref(entry.phone)}
            className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand"
          >
            <p className="text-[11px] uppercase tracking-wide text-muted">
              {index === 0
                ? t.helpPage.byPhone
                : t.helpPage.branch.replace("{label}", entry.label)}
            </p>
            <p className="mt-1 font-semibold">{PHONE_DISPLAY(entry.phone)}</p>
            <p className="text-xs text-muted">
              {index === 0 ? entry.label : entry.location}
            </p>
          </a>
        ))}
        <a
          href={whatsappHref(
            site.contacts[0]?.whatsapp || site.whatsapp,
            t.helpPage.whatsappMessage,
          )}
          className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand"
          target="_blank"
          rel="noreferrer"
        >
          <p className="text-[11px] uppercase tracking-wide text-muted">
            {t.helpPage.whatsapp}
          </p>
          <p className="mt-1 font-semibold">{site.whatsapp}</p>
          <p className="text-xs text-muted">{t.helpPage.whatsappReply}</p>
        </a>
        <a
          href={`mailto:${site.supportEmail}`}
          className="rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand"
        >
          <p className="text-[11px] uppercase tracking-wide text-muted">
            {t.helpPage.emailSupport}
          </p>
          {/* `break-all` coupait l'adresse en plein milieu (« muanabitinda.si /
              te ») : la police est un cran plus petite et la coupure ne se fait
              qu'entre deux mots si c'est vraiment nécessaire. */}
          <p className="mt-1 break-words text-[13px] font-semibold leading-snug">
            {site.supportEmail}
          </p>
        </a>
      </div>

      <h2 className="mt-8 text-sm font-semibold">{t.helpPage.faqTitle}</h2>
      <div className="mt-3 space-y-3">
        {faq.map((item) => (
          <details
            key={item.question}
            className="group rounded-xl border border-line bg-surface p-4"
          >
            <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden">
              <span className="flex items-start justify-between gap-3">
                {item.question}
                <span
                  aria-hidden
                  className="mt-0.5 shrink-0 text-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {item.answer}
            </p>
            {item.href && (
              <Link
                href={item.href}
                className="mt-2 inline-block text-xs font-semibold text-brand hover:underline"
              >
                {item.linkLabel ?? t.helpPage.seeMore} →
              </Link>
            )}
          </details>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{t.helpPage.contactTitle}</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">
              {t.helpPage.address}
            </dt>
            <dd className="mt-0.5">
              {postalAddress(site)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted">
              {t.helpPage.hours}
            </dt>
            <dd className="mt-0.5">{site.hours}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted">
          {t.helpPage.claim}{" "}
          <Link href="/confidentialite" className="text-brand hover:underline">
            {t.helpPage.privacyLink}
          </Link>{" "}
          {t.helpPage.and}{" "}
          <Link href="/conditions" className="text-brand hover:underline">
            {t.helpPage.termsLink}
          </Link>
          .
        </p>
      </section>
    </main>

      <AssistantDock locale={locale} />

      <SiteFooter />
    </>
  );
}
