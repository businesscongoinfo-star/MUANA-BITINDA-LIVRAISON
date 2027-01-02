import { PrintLink } from "@/components/print-link";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { getProfile, listPayouts, type PayoutsView } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { FINANCE_ROLES } from "../finance/access";
import { PayoutsClient } from "./payouts-client";

export const instant = false;
export const metadata = { title: "Décaissements" };

/** Argent envoyé par Mobile Money : demandes des vendeurs et décaissements directs. */
export default async function PayoutsPage() {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const role = await getProfile(session).then(
    (profile) => profile?.role ?? null,
    () => null,
  );
  const allowed = role !== null && FINANCE_ROLES.has(role) && role !== "COUNTRY_ADMIN";

  let view: PayoutsView | null = null;
  let problem: AdminApiProblem | null = null;
  if (allowed) {
    try {
      view = await listPayouts(session);
    } catch (cause) {
      problem = await describeApiProblem(cause);
    }
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
        {text("decaissement/titre")}
      </h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("decaissement/intro")}</p>
      {view && (
        <div className="mt-4">
          <PrintLink href="/admin/rapport/decaissements">{text("impression/imprimer")}</PrintLink>
        </div>
      )}
      {!allowed && (
        <p className="mt-5 max-w-lg rounded-xl border border-line bg-surface p-5 text-sm">
          {text("decaissement/reserve")}
        </p>
      )}
      {problem && <ApiErrorPanel problem={problem} />}
      {view && <PayoutsClient view={view} />}
    </>
  );
}
