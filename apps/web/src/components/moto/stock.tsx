import { card } from "@/app/fournisseur/styles";
import type { MotoKey, MotoTools } from "@/lib/moto/text";
import type { Movement, Product } from "@/lib/moto/types";

/** Quantité restante, et l'alerte quand il faut réapprovisionner. */
export function StockLevel({ product, t }: { product: Product; t: MotoTools["t"] }) {
  const low = product.quantity <= product.alertAt;
  return (
    <p className="flex items-center gap-3">
      {low && (
        <span className={`rounded-md px-2 py-1 text-[13px] font-semibold ${product.quantity === 0 ? "bg-rose-500/15 text-danger" : "bg-amber-500/15 text-warn"}`}>
          {t(product.quantity === 0 ? "stock-out" : "stock-low")}
        </span>
      )}
      <span className="min-w-12 text-right text-2xl font-bold tabular-nums">{product.quantity}</span>
    </p>
  );
}

/** Journal des mouvements : rien n'entre ni ne sort sans une ligne. */
export function Movements({ rows, tools }: { rows: Movement[]; tools: MotoTools }) {
  const { t, moment } = tools;
  return (
    <section>
      <h2 className="text-xl normal-case">{t("movements")}</h2>
      {rows.length === 0 ? (
        <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{t("no-movements")}</p>
      ) : (
        <div className={`${card} mt-3 overflow-x-auto`} tabIndex={0} role="region" aria-label={t("movements")}>
          <table className="w-full min-w-[40rem] text-left text-[15px]">
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                {(["date", "product", "movement", "quantity", "balance"] as const).map((key) => (
                  <th key={key} className={`px-5 py-3 font-medium ${key === "quantity" || key === "balance" ? "text-right" : ""}`}>{t(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap px-5 py-3 text-sm tabular-nums text-muted">{moment(row.createdAt)}</td>
                  <td className="px-5 py-3 font-medium">{row.productName}</td>
                  <td className="px-5 py-3">
                    {t(`move-${row.type}` as MotoKey)}
                    {(row.rideReference || row.note) && (
                      <span className="block text-sm text-muted">{[row.rideReference, row.note].filter(Boolean).join(", ")}</span>
                    )}
                  </td>
                  <td className={`px-5 py-3 text-right font-semibold tabular-nums ${row.quantity > 0 ? "text-ok" : ""}`}>
                    {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">{row.balance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
