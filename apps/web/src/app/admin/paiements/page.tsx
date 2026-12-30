import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { getFxSettings, getProfile, type FxSettings } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { FINANCE_ROLES } from "../finance/access";
import { FxClient } from "./fx-client";

export const instant = false;
export const metadata = { title: "Paiements par pays" };

/** Pays d'où l'on peut payer, frais de chacun et taux de change. */
export default async function CountryPaymentsPage() {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const role = await getProfile(session).then(
    (profile) => profile?.role ?? null,
    () => null,
  );
  const allowed = role !== null && FINANCE_ROLES.has(role) && role !== "COUNTRY_ADMIN";

  let settings: FxSettings | null = null;
  let problem: AdminApiProblem | null = null;
  if (allowed) {
    try {
      settings = await getFxSettings(session);
    } catch (cause) {
      problem = await describeApiProblem(cause);
    }
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("change/titre")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("change/intro")}</p>
      {!allowed && (
        <p className="mt-5 max-w-lg rounded-xl border border-line bg-surface p-5 text-sm">
          {text("change/reserve")}
        </p>
      )}
      {problem && <ApiErrorPanel problem={problem} />}
      {settings && <FxClient settings={settings} />}
    </>
  );
}
