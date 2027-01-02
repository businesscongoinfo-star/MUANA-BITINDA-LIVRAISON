import Link from "next/link";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { LiveFleet } from "@/components/moto/live-fleet";
import { flag } from "@/lib/flag";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { FleetRider, MotoSettings } from "@/lib/moto/types";
import { Heading } from "../heading";
import { load } from "../load";

export const instant = false;

/** Carte en direct : où est chaque motard, et ce qu'il fait. */
export default async function LiveMapPage({ searchParams }: PageProps<"/admin/moto/carte">) {
  const asked = (await searchParams).pays;
  const pays = typeof asked === "string" && /^[A-Z]{2}$/.test(asked) ? asked : undefined;
  const tools = motoTools(await currentLocale());
  const { t } = tools;
  const source = `team/fleet${pays ? `?country=${pays}` : ""}`;
  const { data, problem } = await load(() => Promise.all([readMoto<FleetRider[]>(source), readMoto<MotoSettings>("team/settings")]));
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [riders, { zones }] = data;
  const countries = [...new Set(zones.flatMap((zone) => zone.country ?? []))];

  return (
    <div className="space-y-5">
      <Heading title={t("live-map")} intro={t("live-map-text")} />
      {countries.length > 1 && (
        <nav aria-label={t("country")} className="flex flex-wrap gap-1">
          {["", ...countries].map((code) => (
            <Link
              key={code}
              href={`/admin/moto/carte${code ? `?pays=${code}` : ""}`}
              aria-current={(pays ?? "") === code ? "true" : undefined}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                (pays ?? "") === code ? "bg-brand-soft text-brand-dark" : "text-muted hover:bg-surface-2 hover:text-foreground"
              }`}
            >
              {code && <span aria-hidden>{flag(code)}</span>}
              {code ? tools.country(code) : t("all-countries")}
            </Link>
          ))}
        </nav>
      )}
      {riders.length === 0 ? (
        <p className={`${card} p-5 text-[15px] text-muted`}>{t("live-none")}</p>
      ) : (
        <LiveFleet key={source} initial={riders} source={source} center={(zones.find((zone) => zone.country === pays) ?? zones[0])?.depot} rideLinks />
      )}
    </div>
  );
}
