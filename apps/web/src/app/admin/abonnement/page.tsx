import { getAdminSubscription, type AdminSubscriptionView } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { SubscriptionAdmin } from "./subscription-admin";

export const instant = false;

/**
 * Abonnement des boutiques — configuration manuelle de la direction.
 *
 * Montant et instructions sont posés ici ; chaque vendeur dépose une
 * référence (virement ou Mobile Money) et l'équipe la valide. Zéro
 * passerelle automatique, zéro clé API.
 */
export default async function AdminSubscription() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let view: AdminSubscriptionView | null = null;
  let problem: AdminApiProblem | null = null;
  try {
    view = await getAdminSubscription(session);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("abonnement/titre")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{text("abonnement/intro")}</p>
        </div>
      </div>
      {problem && <ApiErrorPanel problem={problem} />}
      {view && <SubscriptionAdmin locale={await currentLocale()} view={view} />}
    </>
  );
}
