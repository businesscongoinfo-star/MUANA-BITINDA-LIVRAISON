import type { Metadata } from "next";
import Link from "next/link";
import { ClosedPage } from "@/components/closed-page";
import { PageBanner } from "@/components/page-banner";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { getClientMe, getSiteSettings } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { CoverageList } from "@/components/moto/coverage";
import { coverage, openZones } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import { readSession } from "@/lib/server-api";
import { OrderForm } from "./order-form";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  return { title: t("page-title"), description: t("page-intro") };
}

/** Commander une course à moto : adresses, prix calculé, commande. */
export default async function MotoOrderPage({ searchParams }: PageProps<"/course-moto">) {
  const site = await getSiteSettings();
  const locale = await currentLocale(site.defaultLocale);
  const tools = motoTools(locale);
  const { t, money, km } = tools;
  const track = (
    <Link
      href="/course-moto/suivi"
      className="inline-flex min-h-11 items-center rounded-lg border border-white/40 px-5 text-sm font-medium text-white hover:border-white"
    >
      {t("track-mine")}
    </Link>
  );
  if (!site.features.moto) return <ClosedPage service="moto" active="moto">{track}</ClosedPage>;

  const session = await readSession();
  const [{ ville }, zones, countries, me] = await Promise.all([
    searchParams,
    openZones(),
    coverage(),
    session.token ? getClientMe(session).catch(() => null) : null,
  ]);

  return (
    <>
      <SiteHeader active="moto" site={site} />
      <main id="main" className="flex-1">
        <PageBanner title={t("page-title")} intro={t("page-intro")} photo="livraison-moto">
          <div className="flex flex-wrap gap-3">
            {zones.length > 0 && (
              <a href="#commande" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 text-sm font-semibold hover:bg-brand-light">
                {t("see-price")}
              </a>
            )}
            {track}
          </div>
        </PageBanner>

        {zones.length === 0 ? (
          <section className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
            <h2 className="text-2xl normal-case">{t("no-rates")}</h2>
            <p className="mb-6 mt-2 text-[15px] leading-relaxed text-muted">{t("no-rates-text")}</p>
            <CoverageList countries={countries} site={site} tools={tools} />
          </section>
        ) : (
          <>
            <section id="commande" className="mx-auto w-full max-w-7xl scroll-mt-24 px-4 py-10 sm:px-6 lg:py-14">
              <OrderForm
                zones={zones}
                start={typeof ville === "string" ? ville : undefined}
                client={me ? { name: me.fullName ?? "", phone: me.phone ?? "", email: me.email ?? "" } : null}
              />
            </section>

            <section className="border-t border-line bg-surface">
              <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
                <h2 className="text-2xl normal-case">{t("rates-title")}</h2>
                <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{t("rates-text")}</p>
                <div className="mt-7 grid gap-10 lg:grid-cols-2">
                  {zones.map((zone) => {
                    const cash = (amount: number) => money(amount, zone.currency);
                    const extras: [string, string][] = [
                      ...(zone.extraPerKm > 0 ? [[t("rate-extra"), cash(zone.extraPerKm)] as [string, string]] : []),
                      ...(zone.sizeFees.MEDIUM > 0 ? [[t("size-MEDIUM"), `+ ${cash(zone.sizeFees.MEDIUM)}`] as [string, string]] : []),
                      ...(zone.sizeFees.LARGE > 0 ? [[t("size-LARGE"), `+ ${cash(zone.sizeFees.LARGE)}`] as [string, string]] : []),
                      ...(zone.expressFee > 0 ? [[t("express"), `+ ${cash(zone.expressFee)}`] as [string, string]] : []),
                      ...(zone.nightPercent > 0
                        ? [[t("rate-night", { from: zone.nightFrom, to: zone.nightTo }), `+ ${zone.nightPercent} %`] as [string, string]]
                        : []),
                    ];
                    return (
                      <table key={zone.id} className="w-full self-start text-left text-[15px]">
                        <caption className="pb-3 text-left text-lg font-semibold">{zone.country ? `${zone.name}, ${tools.country(zone.country)}` : zone.name}</caption>
                        <tbody className="divide-y divide-line border-y border-line">
                          {zone.tiers.map((tier, index) => (
                            <tr key={tier.upToKm}>
                              <th scope="row" className="py-3 pr-4 font-normal">
                                {index === 0
                                  ? t("rate-first", { km: km(tier.upToKm) })
                                  : t("rate-next", { from: km(zone.tiers[index - 1].upToKm), km: km(tier.upToKm) })}
                              </th>
                              <td className="py-3 text-right font-semibold tabular-nums">{cash(tier.price)}</td>
                            </tr>
                          ))}
                          {extras.map(([label, value]) => (
                            <tr key={label} className="text-muted">
                              <th scope="row" className="py-3 pr-4 font-normal">{label}</th>
                              <td className="py-3 text-right tabular-nums">{value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    );
                  })}
                </div>
              </div>
            </section>

            {countries.length > 0 && (
              <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
                <h2 className="mb-6 text-2xl normal-case">{t("where-title")}</h2>
                <CoverageList countries={countries} site={site} tools={tools} />
              </section>
            )}
          </>
        )}
      </main>
      <SiteFooter site={site} />
    </>
  );
}
