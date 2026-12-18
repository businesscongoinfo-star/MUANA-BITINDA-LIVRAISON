import Link from "next/link";
import {
  listColleagues,
  listInternalThreads,
  type Colleague,
  type InternalThread,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { TeamMessenger } from "./team-messenger";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;
export async function generateMetadata() {
  const t = adminText(await currentLocale());
  return { title: t("messages/titre") };
}

/**
 * Messagerie interne.
 *
 * Elle est ouverte à **tout le personnel** : c'est le point de l'outil. Un
 * agent qui doit joindre un collègue d'un autre bureau n'attend pas qu'on lui
 * accorde un droit ; il écrit ici, et la conversation reste attachée au
 * dossier.
 */
export default async function AdminMessages({
  searchParams,
}: {
  searchParams: Promise<{ to?: string | string[] }>;
}) {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const params = await searchParams;
  const to = Array.isArray(params.to) ? params.to[0] : params.to;

  let body: {
    data: InternalThread[];
    unread: number;
    me: string | null;
  } | null = null;
  let colleagues: Colleague[] = [];
  let selfId = "";
  let problem: AdminApiProblem | null = null;

  try {
    const [threads, directory] = await Promise.all([
      listInternalThreads(session),
      listColleagues(session).catch(() => []),
    ]);
    body = threads;
    colleagues = directory;
    selfId = threads.me ?? "";
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!body) {
    return (
      <>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("messages/titre")}</h1>
        <p className="mt-1 text-sm text-muted">
          {text("messages/conversations-internes-entre-collegues")}
        </p>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const unread = body.data.reduce((total, thread) => total + thread.unread, 0);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("messages/titre")}</h1>
          <p className="mt-1 text-sm text-muted">
            {body.data.length}{" "}
            {text(
              body.data.length > 1
                ? "messages/conversations"
                : "messages/conversation",
            )}
            {unread > 0
              ? ` · ${unread} ${text(unread > 1 ? "messages/messages" : "messages/message")} ${text(unread > 1 ? "messages/non-lus" : "messages/non-lu")}`
              : ` · ${text("messages/tout-est-lu")}`}
          </p>
        </div>
        <Link
          href="/admin/team"
          className="rounded-xl border border-line px-3 py-2 text-xs font-medium hover:border-brand"
        >{text("messages/annuaire")}</Link>
      </div>

      <p className="mt-3 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">{text("messages/ecrivez-ici")}</p>

      <TeamMessenger
        initialThreads={body.data}
        colleagues={colleagues}
        selfId={selfId}
        initialRecipients={to ? [to] : []}
      />
    </>
  );
}
