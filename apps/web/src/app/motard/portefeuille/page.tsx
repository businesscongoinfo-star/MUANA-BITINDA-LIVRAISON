import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { WalletView } from "@/components/moto/wallet";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { RiderHome, PartnerWallet } from "@/lib/moto/types";

export const instant = false;

export default async function WalletPage() {
  const { t } = motoTools(await currentLocale());
  const answer = await Promise.all([
    readMoto<RiderHome>("rider"),
    readMoto<PartnerWallet>("rider/wallet"),
  ]).then(
    ([home, wallet]) => ({ home, wallet, cause: null }),
    (cause: unknown) => ({ home: null, wallet: null, cause }),
  );
  if (!answer.home) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const { rider: owner } = answer.home;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl normal-case sm:text-3xl">{t("wallet")}</h1>
        <PrintLink href="/motard/rapport/portefeuille">{t("print")}</PrintLink>
      </div>
      <WalletView space="rider" wallet={answer.wallet} phone={owner.phone} holder={owner.name} />
    </div>
  );
}
