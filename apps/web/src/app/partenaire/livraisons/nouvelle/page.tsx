import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { Message } from "@/components/moto/bits";
import { RideForm } from "@/components/moto/ride-form";
import { currentLocale } from "@/lib/i18n/server";
import { openZones, readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { MerchantHome } from "@/lib/moto/types";

export const instant = false;

export default async function NewPartnerDelivery() {
  const { t } = motoTools(await currentLocale());
  const answer = await Promise.all([readMoto<MerchantHome>("merchant"), openZones()]).then(
    ([home, zones]) => ({ home, zones, cause: null }),
    (cause: unknown) => ({ home: null, zones: [], cause }),
  );
  if (!answer.home) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const { home, zones } = answer;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl normal-case sm:text-3xl">{t("new-delivery")}</h1>
        <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-muted">
          {t(home.merchant.closing ? "new-delivery-closing" : "new-delivery-text")}
        </p>
      </div>
      {zones.length === 0 ? (
        <Message tone="warn">{t("no-rates-text")}</Message>
      ) : (
        <RideForm mode="merchant" zones={zones} merchant={home.merchant} products={home.products.filter((row) => row.active)} />
      )}
    </div>
  );
}
