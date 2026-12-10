import { listShippingRates } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { RateGrid, type RateRow } from "./rate-grid";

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
  let problem: AdminApiProblem | null = null;

  try {
    rates = await listShippingRates(session);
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
    </>
  );
}
