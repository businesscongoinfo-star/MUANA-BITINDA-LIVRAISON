import Link from "next/link";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { DueSummary, Merchant, MotoSettings } from "@/lib/moto/types";
import { Heading } from "../heading";
import { isSuperAdmin, load } from "../load";
import { AddMerchant } from "./merchant-fields";

export const instant = false;

export default async function MerchantsPage() {
  const { t, money } = motoTools(await currentLocale());
  const { data, problem } = await load(() =>
    Promise.all([
      readMoto<Merchant[]>("team/merchants"),
      readMoto<{ merchants: DueSummary[] }>("team/due"),
      readMoto<MotoSettings>("team/settings"),
      isSuperAdmin(),
    ]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [merchants, due, settings, superAdmin] = data;
  return (
    <div className="space-y-5">
      <Heading title={t("merchants")} intro={t("merchants-text")} />
      {superAdmin ? (
        <AddMerchant zones={settings.zones.map(({ id, name }) => ({ id, name }))} />
      ) : (
        <p className="text-sm text-muted">{t("only-super")}</p>
      )}
      {merchants.length === 0 ? (
        <p className={`${card} p-5 text-[15px] text-muted`}>{t("no-merchants")}</p>
      ) : (
        <ul className={`${card} divide-y divide-line`}>
          {merchants.map((merchant) => {
            const owed = due.merchants.filter((row) => row.partyId === merchant.id);
            return (
              <li key={merchant.id}>
                <Link href={`/admin/moto/marchands/${merchant.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 hover:bg-surface-2">
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block text-[15px] font-semibold">{merchant.name}</span>
                    <span className="block text-sm text-muted">{[merchant.contactName, merchant.city, merchant.country].filter(Boolean).join(", ")}</span>
                  </span>
                  {!merchant.active && <span className="rounded-md bg-rose-500/15 px-2 py-1 text-[13px] font-semibold text-danger">{t("blocked")}</span>}
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums">{owed.map((row) => money(row.expected, row.currency)).join(", ") || "0"}</span>
                    <span className="text-sm text-muted">{t("owed")}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
