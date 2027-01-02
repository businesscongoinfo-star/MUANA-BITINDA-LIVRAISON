import Link from "next/link";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { Notice } from "@/app/fournisseur/ui";
import {
  getIntegrations,
  getNewsletterGroups,
  listCampaigns,
  type NewsletterCampaign,
  type NewsletterList,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { NewsletterDesk } from "./newsletter-client";

export const instant = false;
export const metadata = { title: "Newsletter" };

/** Écrire, relire, envoyer, puis suivre chaque campagne. */
export default async function AdminNewsletter() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let groups: Record<NewsletterList, number> | null = null;
  let campaigns: NewsletterCampaign[] = [];
  let problem: AdminApiProblem | null = null;
  let ready = true;
  try {
    [groups, campaigns, ready] = await Promise.all([
      getNewsletterGroups(session),
      listCampaigns(session),
      // 403 pour un rôle qui écrit sans régler le service : on ne l'alarme pas.
      getIntegrations(session).then(
        ({ email }) => email.configured,
        () => true,
      ),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("newsletter/titre")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("newsletter/intro")}</p>
      {problem && <ApiErrorPanel problem={problem} />}
      {!ready && (
        <div className="mt-5">
          <Notice>
            {text("newsletter/sans-service")}{" "}
            <Link href="/admin/integrations?service=email" className="font-semibold underline">
              {text("newsletter/brancher")}
            </Link>
          </Notice>
        </div>
      )}
      {groups && <NewsletterDesk groups={groups} campaigns={campaigns} ready={ready} />}
    </>
  );
}
