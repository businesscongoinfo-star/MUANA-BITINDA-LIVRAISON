import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { getIntegrations, listMails, type IntegrationsStatus, type MailEntry } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { MailJournal, MailService } from "./emails-client";

export const instant = false;
export const metadata = { title: "E-mails" };

/** Service d'envoi et journal de tous les e-mails de la plateforme (`settings.manage`). */
export default async function EmailsPage() {
  const text = adminText(await currentLocale());
  const session = await readSession();
  let status: IntegrationsStatus["email"] | null = null;
  let mails: MailEntry[] = [];
  let problem: AdminApiProblem | null = null;
  try {
    const [integrations, journal] = await Promise.all([getIntegrations(session), listMails(session)]);
    status = integrations.email;
    mails = journal;
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("emails/titre")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("emails/intro")}</p>
      {problem && <ApiErrorPanel problem={problem} />}
      {status && (
        <div className="mt-6 space-y-8">
          <MailService status={status} />
          <MailJournal mails={mails} />
        </div>
      )}
    </>
  );
}
