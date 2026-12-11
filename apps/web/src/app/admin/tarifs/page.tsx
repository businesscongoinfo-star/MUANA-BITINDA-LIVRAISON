import {
  listCategoryFees,
  listRateCurrencies,
  listShippingRates,
  type CategoryFee,
  type PublicRateCurrency,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { RateGrid, type RateRow } from "./rate-grid";
import { CategoryFeeGrid } from "./category-fee-grid";
import { CurrencyGrid } from "./currency-grid";
import type { CargoCategory } from "@mb/shared";

export const instant = false;
export const metadata = { title: "Tarifs d’expédition" };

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
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Tarifs d’expédition
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Le prix d’un envoi, par liaison. La grille remplace la saisie à la
          main au guichet : deux agents n’annoncent plus deux prix différents
          pour le même carton.
        </p>
      </div>

      <div className="mt-4 rounded-xl border border-line bg-surface p-4 text-[12px] leading-relaxed text-muted">
        <p className="font-semibold text-foreground">Comment le prix est calculé</p>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>
            La <strong>correspondance la plus précise</strong> l’emporte :
            <code className="mx-1">CG → CD</code> passe avant{" "}
            <code className="mx-1">CG → *</code>, lui-même avant le tarif
            général <code className="mx-1">* → *</code>.
          </li>
          <li>
            Le poids facturé est le plus grand du <strong>poids réel</strong> et
            du <strong>poids volumétrique</strong> (1 m³ ≈ 167 kg), avec le
            minimum de kilos du corridor.
          </li>
          <li>
            Le <strong>minimum de facturation</strong> s’applique toujours : un
            petit colis coûte le prix du traitement.
          </li>
        </ul>
      </div>

      {problem && <ApiErrorPanel problem={problem} />}

      <div className="mt-5">
        <RateGrid rates={rows} />
      </div>

      {fees && (
        <section className="mt-8">
          <h2 className="text-base font-semibold">Prix par catégorie de marchandise</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Un kilo de cosmétiques, de médicaments ou de vivres ne coûte pas le
            même prix à transporter. Le supplément choisi ici s’ajoute au fret
            du corridor — et il est publié sur la page Tarifs, pour que le
            client le voie avant de commander.
          </p>
          <div className="mt-4">
            <CategoryFeeGrid fees={fees} currency={rates[0]?.currency ?? "USD"} />
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-base font-semibold">Devise affichée par pays</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Chaque tarif est enregistré dans sa devise. Choisissez ici celle que
          la page Tarifs publie pour un pays d’arrivée : un prix en francs CFA
          pour Pointe-Noire, en dollars pour Dubaï. Sans choix, le tarif garde
          la sienne.
        </p>
        <div className="mt-4">
          <CurrencyGrid rows={currencies} />
        </div>
      </section>
    </>
  );
}
