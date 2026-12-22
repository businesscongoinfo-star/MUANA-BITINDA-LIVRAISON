import { listAdminPartners, type Partner } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { PartnersAdmin } from "./partners-admin";

export const instant = false;

/**
 * Partenaires de la page publique.
 *
 * Liste courte gérée ici (logo, pays, ordre, masquage) et défilée en
 * bandeau sur l'accueil, avec les54 pays africains : l'entreprise est un
 * réseau continental, la page doit le montrer.
 */
export default async function AdminPartners() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let partners: Partner[] = [];
  let problem: AdminApiProblem | null = null;
  try {
    partners = await listAdminPartners(session);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("partenaires/titre")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {text("partenaires/intro")}
          </p>
        </div>
      </div>

      {problem && <ApiErrorPanel problem={problem} />}

      <div className="mt-5">
        <PartnersAdmin initial={partners} />
      </div>
    </>
  );
}
