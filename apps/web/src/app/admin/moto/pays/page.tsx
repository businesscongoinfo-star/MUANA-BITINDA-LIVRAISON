import Link from "next/link";
import { card, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { Message } from "@/components/moto/bits";
import { flag } from "@/lib/flag";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { Candidate, MotoSettings, NetworkCountry } from "@/lib/moto/types";
import { Heading } from "../heading";
import { isSuperAdmin, load } from "../load";
import { AddCountry, CountryContact } from "./country-tools";
import { Appoint, ManagerCard } from "./manager-tools";

export const instant = false;

/** Pays du service, leurs villes et la personne qui y dirige les livraisons. */
export default async function MotoAreasPage() {
  const locale = await currentLocale();
  const { t, country: nameOf } = motoTools(locale);
  const { data, problem } = await load(async () => {
    const superAdmin = await isSuperAdmin();
    const [network, settings, candidates] = await Promise.all([
      readMoto<NetworkCountry[]>("team/network"),
      readMoto<MotoSettings>("team/settings"),
      superAdmin ? readMoto<Candidate[]>("team/managers/candidates") : [],
    ]);
    return { superAdmin, network, settings, candidates };
  });
  if (!data) return <ApiErrorPanel problem={problem} />;
  const { superAdmin, network, settings, candidates } = data;
  const roles = dictionary(locale).admin.roles as Record<string, string>;
  const areas = network.filter((item) => item.code).map(({ code, zones }) => ({ code, zones: zones.map(({ id, name }) => ({ id, name })) }));

  return (
    <div className="space-y-6">
      <Heading title={t("areas-title")} intro={t(superAdmin ? "areas-text" : "areas-mine")} />
      {superAdmin && (
        <Appoint areas={areas} candidates={candidates.map((item) => ({ ...item, role: roles[item.role] ?? item.role }))} />
      )}
      {network.length === 0 && <Message tone="warn">{t("areas-none")}</Message>}

      {network.map((item) => (
        <section key={item.code} className={`${card} overflow-hidden`}>
          <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <h2 className="flex items-center gap-3 text-xl normal-case">
              {item.code && <span aria-hidden className="text-2xl leading-none">{flag(item.code)}</span>}
              {item.code ? nameOf(item.code) : t("no-country")}
            </h2>
            {superAdmin && item.code && (
              <Link href={`/admin/moto/tarifs?pays=${item.code}`} className={ghost}>{t("open-city")}</Link>
            )}
          </header>

          <div className="grid gap-x-8 gap-y-6 p-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div>
              {item.zones.length === 0 ? (
                <p className="text-[15px] leading-relaxed text-muted">{t("no-city-here")}</p>
              ) : (
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={item.code ? nameOf(item.code) : t("no-country")}>
                  <table className="w-full min-w-md text-left text-[15px]">
                    <thead className="text-sm text-muted">
                      <tr>
                        {[t("city"), t("active-riders"), t("merchants"), t("under-way"), t("delivered-today")].map((label, index) => (
                          <th key={label} scope="col" className={`whitespace-nowrap pb-2 font-medium ${index ? "pl-3 text-right" : ""}`}>{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line border-y border-line">
                      {item.zones.map((zone) => (
                        <tr key={zone.id}>
                          <th scope="row" className="py-3 font-semibold">
                            {zone.name}
                            <span className={`block whitespace-nowrap text-sm font-normal ${zone.active ? "text-ok" : "text-muted"}`}>{t(zone.active ? "open-online" : "closed-online")}</span>
                          </th>
                          {[zone.riders, zone.merchants, zone.open, zone.delivered].map((count, index) => (
                            <td key={index} className="py-3 pl-3 text-right tabular-nums">{count}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!item.code && <p className="mt-3 text-sm text-muted">{t("no-country-text")}</p>}
              {superAdmin && item.code && <CountryContact key={JSON.stringify(settings.countries)} code={item.code} countries={settings.countries} />}
            </div>

            <div>
              <h3 className="text-base font-bold">{t("managers")}</h3>
              {item.managers.length === 0 ? (
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{t("no-manager")}</p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {item.managers.map((manager) => (
                    <li key={manager.id} className="py-4 first:pt-2 last:pb-0">
                      <ManagerCard manager={manager} here={item.code} areas={areas} superAdmin={superAdmin} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ))}
      {superAdmin && <AddCountry countries={settings.countries} />}
    </div>
  );
}
