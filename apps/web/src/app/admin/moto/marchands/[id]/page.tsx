import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { button, card, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { ScenePanel } from "@/components/dashboard/scene-panel";
import { Movements } from "@/components/moto/stock";
import { PeriodPicker } from "@/components/moto/period-picker";
import { PrintLink } from "@/components/print-link";
import { ApiError } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { DueSummary, Merchant, MotoSettings, Movement, Overview, PartnerWallet, Product, TeamRide } from "@/lib/moto/types";
import { isSuperAdmin } from "../../load";
import { PersonActions, TransferForm } from "../../people-tools";
import { RideRows } from "../../ride-rows";
import { EditMerchant } from "../merchant-fields";
import { StockBoard } from "./stock-tools";

export const instant = false;

/** Dossier d'un e-commerçant : son activité, son stock, son argent, ses conditions. */
export default async function MerchantPage({ params, searchParams }: PageProps<"/admin/moto/marchands/[id]">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const id = encodeURIComponent((await params).id);
  const range = rangeOf((await searchParams) as RangeParams, "30");
  const tools = motoTools(await currentLocale());
  const { t, money } = tools;
  const answer = await Promise.all([
    readMoto<Merchant>(`team/merchants/${id}`),
    readMoto<Overview>(`team/overview?${rangeQuery(range)}&merchant=${id}`),
    readMoto<TeamRide[]>(`team/rides?${rangeQuery(range)}&merchant=${id}&open=1`),
    readMoto<Product[]>(`team/merchants/${id}/products`),
    readMoto<Movement[]>(`team/merchants/${id}/movements?${rangeQuery(range)}`),
    readMoto<{ merchants: DueSummary[] }>("team/due"),
    readMoto<PartnerWallet>(`team/wallets/${id}`),
    readMoto<MotoSettings>("team/settings"),
    isSuperAdmin(),
  ]).then((data) => ({ data, cause: null }), (cause: unknown) => ({ data: null, cause }));
  if (!answer.data) {
    if (answer.cause instanceof ApiError && answer.cause.status === 404) notFound();
    return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  }
  const [merchant, overview, rides, products, movements, due, wallet, settings, superAdmin] = answer.data;
  const owed = due.merchants.filter((row) => row.partyId === merchant.id);
  const zone = settings.zones.find((row) => row.id === merchant.zoneId) ?? settings.zones[0];
  const list = (rows: [number, string][]) => rows.map(([amount, currency]) => money(amount, currency)).join(", ") || "0";

  return (
    <div className="space-y-6">
      <ScenePanel
        scene="boutique"
        title={merchant.name}
        intro={[merchant.contactName, merchant.phone, merchant.email, merchant.city, merchant.country].filter(Boolean).join(", ")}
        figures={[
          { label: t("delivered-count"), value: String(overview.counts.delivered), hint: t("received-n", { n: overview.counts.total }) },
          { label: t("goods-in"), value: list(overview.money.filter((row) => row.goods > 0).map((row) => [row.goods, row.currency])) },
          { label: t("owed"), value: list(owed.map((row) => [row.expected, row.currency])) },
          { label: t("wallet"), value: list(wallet.balances.map((row) => [row.available, row.currency])) },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/moto/courses/nouvelle?marchand=${merchant.id}`} className={button}>{t("new-delivery")}</Link>
        {owed.length > 0 && <Link href="/admin/moto/caisse?qui=marchands" className={ghost}>{t("settle")}</Link>}
        <PrintLink href="/admin/rapport/moto-marchand" params={{ id: merchant.id, du: range.from, au: range.to }}>{t("report")}</PrintLink>
        <PrintLink href="/admin/rapport/moto-stock" params={{ id: merchant.id, du: range.from, au: range.to }}>{t("report-stock")}</PrintLink>
      </div>

      <section>
        <h2 className="text-xl normal-case">{t("stock")}</h2>
        <StockBoard merchantId={merchant.id} products={products} currency={zone?.currency ?? "XAF"} />
      </section>

      <PeriodPicker base={`/admin/moto/marchands/${merchant.id}`} range={range} t={t} />
      <Movements rows={movements} tools={tools} />
      <section>
        <h2 className="text-xl normal-case">{t("deliveries")}</h2>
        <RideRows rides={rides} tools={tools} empty={t("no-deliveries")} />
      </section>

      {superAdmin && (
        <>
          <section className={`${card} p-5`}>
            <h2 className="text-lg normal-case">{t("credit-wallet")}</h2>
            <p className="mb-4 mt-1 text-sm text-muted">{t("credit-wallet-text")}</p>
            <TransferForm kind="MERCHANT" partyId={merchant.id} currency={zone?.currency ?? "XAF"} />
          </section>
          <EditMerchant key={JSON.stringify(merchant)} merchant={merchant} zones={settings.zones.map(({ id: value, name }) => ({ id: value, name }))} />
          <PersonActions path={`team/merchants/${merchant.id}`} active={merchant.active} leave="/admin/moto/marchands" />
        </>
      )}
    </div>
  );
}
