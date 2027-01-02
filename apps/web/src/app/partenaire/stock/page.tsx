import { connection } from "next/server";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { Movements, StockLevel } from "@/components/moto/stock";
import { PeriodPicker } from "@/components/moto/period-picker";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { Movement, Product } from "@/lib/moto/types";

export const instant = false;

/** Stock gardé au dépôt : ce qui reste, et chaque entrée ou sortie. */
export default async function PartnerStockPage({ searchParams }: PageProps<"/partenaire/stock">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const range = rangeOf((await searchParams) as RangeParams, "30");
  const tools = motoTools(await currentLocale());
  const { t } = tools;
  const answer = await Promise.all([
    readMoto<Product[]>("merchant/products"),
    readMoto<Movement[]>(`merchant/movements?${rangeQuery(range)}`),
  ]).then(
    ([products, movements]) => ({ products, movements, cause: null }),
    (cause: unknown) => ({ products: null, movements: [], cause }),
  );
  if (!answer.products) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const products = answer.products.filter((product) => product.active || product.quantity > 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl normal-case sm:text-3xl">{t("stock")}</h1>
        <PrintLink href="/partenaire/rapport/stock" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
      </div>
      {products.length === 0 ? (
        <p className={`${card} p-5 text-[15px] leading-relaxed text-muted`}>{t("stock-empty-partner")}</p>
      ) : (
        <ul className={`${card} divide-y divide-line`}>
          {products.map((product) => (
            <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 px-5 py-4">
              <div className="min-w-0 flex-1 basis-52">
                <p className="text-[15px] font-semibold">{product.name}</p>
                {product.sku && <p className="text-sm text-muted">{product.sku}</p>}
              </div>
              <StockLevel product={product} t={t} />
            </li>
          ))}
        </ul>
      )}
      <PeriodPicker base="/partenaire/stock" range={range} t={t} />
      <Movements rows={answer.movements} tools={tools} />
    </div>
  );
}
