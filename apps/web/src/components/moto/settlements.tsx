import { card } from "@/app/fournisseur/styles";
import { PrintLink } from "@/components/print-link";
import type { MotoTools } from "@/lib/moto/text";
import type { Settlement } from "@/lib/moto/types";

/** Clôtures déjà faites, avec leur reçu. */
export function Settlements({
  rows,
  kind,
  t,
  money,
  day,
  printBase,
}: {
  rows: Settlement[];
  kind: "RIDER" | "MERCHANT";
  printBase: string;
  day: MotoTools["moment"];
} & Pick<MotoTools, "t" | "money">) {
  return (
    <section>
      <h2 className="text-xl normal-case">{t(kind === "RIDER" ? "closings" : "payments")}</h2>
      {rows.length === 0 ? (
        <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{t(kind === "RIDER" ? "no-closings" : "no-payments")}</p>
      ) : (
        <ul className={`${card} mt-3 divide-y divide-line`}>
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-[15px] font-semibold tabular-nums">{row.number}</p>
                <p className="text-sm text-muted">
                  {day(row.createdAt)}
                  {row.rides.length > 0 ? `, ${t("rides-count", { n: row.rides.length })}` : row.adjustmentLabel ? `, ${row.adjustmentLabel}` : ""}
                </p>
                {row.walletCredit > 0 && <p className="text-sm text-ok">{t("sent-to-wallet", { amount: money(row.walletCredit, row.currency) })}</p>}
              </div>
              <p className="text-right">
                <span className="block text-lg font-bold tabular-nums">{money(row.paid, row.currency)}</span>
                <span className="text-sm text-muted">
                  {t(kind === "MERCHANT" || row.rides.length === 0 ? "paid-to-you" : "handed-over")}
                </span>
              </p>
              <PrintLink href={printBase} params={{ id: row.id, du: row.day, au: row.day }}>{t("receipt")}</PrintLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
