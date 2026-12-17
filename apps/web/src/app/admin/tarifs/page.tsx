import {
  listCategoryFees,
  listRateCurrencies,
  listShippingRates,
  type CategoryFee,
  type PublicRateCurrency,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { RateGrid, type RateRow } from "./rate-grid";
import { CategoryFeeGrid } from "./category-fee-grid";
import { CurrencyGrid } from "./currency-grid";
import type { CargoCategory } from "@mb/shared";

export const instant = false;
export async function generateMetadata() {
  const text = adminText(await currentLocale());
  return { title: text("tarifs/titre") };
}

/**
 * Grille tarifaire, par corridor.
 *
 * L'écran répond à un manque concret du guichet : le prix d'un envoi était
 * saisi à la main, donc différent d'un agent à l'autre, et le client ne
 * pouvait rien anticiper depuis le site. Ici la direction fixe les prix une
 * fois ; les colis appliquent la grille, et l'estimation publique en découle.
 */
export default async function RatesPage() {
  const session = await readSession();
  const text = adminText(await currentLocale());

  let rates: Awaited<ReturnType<typeof listShippingRates>> = [];
  let fees: Record<CargoCategory, CategoryFee> | null = null;
  let currencies: PublicRateCurrency[] = [];
  let problem: AdminApiProblem | null = null;

  try {
    // Une seule attente pour les deux lectures : la grille et les suppléments
    // s'affichent sur le même écran, les charger en série doublait le temps
    // d'ouverture de la page.
    const [rateList, feeList, currencyList] = await Promise.all([
      listShippingRates(session),
      listCategoryFees(session).catch(() => null),
      listRateCurrencies(session).catch(() => []),
    ]);
    rates = rateList;
    fees = feeList;
    currencies = currencyList;
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  const rows: RateRow[] = rates.map((rate) => ({
    id: rate.id,
    fromCountry: rate.fromCountry,
    toCountry: rate.toCountry,
    perKgCents: rate.perKgCents,
    perM3Cents: rate.perM3Cents,
    minimumCents: rate.minimumCents,
    minimumKg: rate.minimumKg,
    currency: rate.currency,
    leadTime: rate.leadTime,
    mode: rate.mode,
    active: rate.active,
    note: rate.note,
  }));

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("tarifs/titre")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">{text("tarifs/intro")}</p>
      </div>

      <div className="mt-4 rounded-xl border border-line bg-surface p-4 text-[12px] leading-relaxed text-muted">
        <p className="font-semibold text-foreground">{text("tarifs/comment-calcule")}</p>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>{text("tarifs/prevaut-la")} <strong>{text("tarifs/prevaut-forte")}</strong> {text("tarifs/prevaut-emporte")}<code className="mx-1">CG → CD</code> {text("tarifs/prevaut-passe")}{" "}
            <code className="mx-1">CG → *</code>{text("tarifs/prevaut-generale")} <code className="mx-1">* → *</code>.
          </li>
          <li>{text("tarifs/poids-debut")} <strong>{text("tarifs/poids-reel")}</strong> {text("tarifs/poids-et")} <strong>{text("tarifs/poids-volum")}</strong> {text("tarifs/poids-suite")}</li>
          <li>{text("tarifs/minfact-debut")} <strong>{text("tarifs/minfact-forte")}</strong> {text("tarifs/minfact-suite")}</li>
        </ul>
      </div>

      {problem && <ApiErrorPanel problem={problem} />}

      <div className="mt-5">
        <RateGrid rates={rows} />
      </div>

      {fees && (
        <section className="mt-8">
          <h2 className="text-base font-semibold">{text("tarifs/categorie-titre")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{text("tarifs/categorie-aide")}</p>
          <div className="mt-4">
            <CategoryFeeGrid fees={fees} currency={rates[0]?.currency ?? "USD"} />
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-base font-semibold">{text("tarifs/devise-pays-titre")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">{text("tarifs/devise-pays-aide")}</p>
        <div className="mt-4">
          <CurrencyGrid rows={currencies} />
        </div>
      </section>
    </>
  );
}
