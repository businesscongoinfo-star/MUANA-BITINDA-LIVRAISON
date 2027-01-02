import { ApiErrorPanel } from "@/components/admin-api-error";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { MotoSettings } from "@/lib/moto/types";
import { Heading } from "../heading";
import { isSuperAdmin, load } from "../load";
import { RulesForm } from "./rules-form";
import { Zones } from "./zone-form";

export const instant = false;

/** Tarifs et commissions : la direction saisit, tout le reste se calcule. */
export default async function MotoRatesPage({ searchParams }: PageProps<"/admin/moto/tarifs">) {
  const { pays } = await searchParams;
  const { t } = motoTools(await currentLocale());
  const { data, problem } = await load(() => Promise.all([readMoto<MotoSettings>("team/settings"), isSuperAdmin()]));
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [settings, superAdmin] = data;
  return (
    <div className="space-y-8">
      <Heading title={t("rates-admin")} intro={t(superAdmin ? "rates-admin-text" : "only-super")} />
      <Zones zones={settings.zones} editable={superAdmin} country={typeof pays === "string" ? pays : undefined} />
      {superAdmin && <RulesForm key={JSON.stringify({ ...settings, zones: 0 })} settings={settings} />}
    </div>
  );
}
