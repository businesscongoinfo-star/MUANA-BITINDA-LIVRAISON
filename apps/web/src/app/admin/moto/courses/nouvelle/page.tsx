import { ApiErrorPanel } from "@/components/admin-api-error";
import { Message } from "@/components/moto/bits";
import { RideForm } from "@/components/moto/ride-form";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { Merchant, MotoSettings } from "@/lib/moto/types";
import { Heading } from "../../heading";
import { isSuperAdmin, load } from "../../load";

export const instant = false;

export default async function NewRidePage({ searchParams }: PageProps<"/admin/moto/courses/nouvelle">) {
  const { marchand } = await searchParams;
  const { t } = motoTools(await currentLocale());
  const { data, problem } = await load(() =>
    Promise.all([readMoto<MotoSettings>("team/settings"), readMoto<Merchant[]>("team/merchants"), isSuperAdmin()]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [settings, merchants, superAdmin] = data;
  const zones = settings.zones.map(({ id, name, currency, depot }) => ({ id, name, currency, center: depot }));
  return (
    <div className="space-y-6">
      <Heading title={t("new-ride")} intro={t("new-ride-text")} />
      {zones.length === 0 ? (
        <Message tone="warn">{t("no-zones")}</Message>
      ) : (
        <RideForm
          mode="team"
          zones={zones}
          merchants={merchants}
          superAdmin={superAdmin}
          merchantId={typeof marchand === "string" ? marchand : undefined}
        />
      )}
    </div>
  );
}
