import Link from "next/link";
import {
  formatDate,
  listPublicTickets,
  listStaffThreads,
  SUPPORT_STATUS_LABELS,
  SUPPORT_TOPIC_LABELS,
  type PublicTicket,
  type SupportThread,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { PublicTicketReply } from "./public-ticket-reply";
import { StaffReplyForm } from "./reply-form";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;
export const metadata = { title: "Support et réclamations" };

const STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-blue-500/15 text-blue-300 ring-blue-200",
  PENDING: "bg-amber-500/15 text-amber-300 ring-amber-200",
  RESOLVED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * File de support de l'équipe.
 *
 * Une conversation par ligne, avec son client, son colis et sa référence. La
 * réponse part avec le jeton du membre : l'API revérifie `support.manage`, donc
 * cette page n'accorde aucun droit qu'elle ne possède pas.
 */
export default async function AdminSupport({
  searchParams,
}: { searchParams: Promise<{ status?: string | string[]; search?: string | string[]; claim?: string | string[] }>; }) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const search = first(params.search) ?? "";
  const claimsOnly = first(params.claim) === "1";

  const session = await readSession();

  let threads: (SupportThread & { customerName: string })[] | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    threads = await listStaffThreads(
      { status, search, claim: claimsOnly },
      session,
    );
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  // Les tickets ouverts depuis la page publique n'ont pas de session client :
  // ils vivent dans leur propre file. On les charge à part pour qu'un souci sur
  // l'une des deux files n'efface pas l'autre.
  let publicTickets: PublicTicket[] = [];
  try {
    publicTickets = await listPublicTickets({ status, search }, session);
  } catch {
    publicTickets = [];
  }

  if (!threads) {
    return (
      <>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("support/support-et-reclamations")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {text("support/conversations-ouvertes-par-les-clients-depuis")}
        </p>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const open = threads.filter((row) => row.status !== "RESOLVED").length;
  const claims = threads.filter((row) => Boolean(row.claim)).length;
  const waiting = threads.filter((row) => row.status === "OPEN").length;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("support/support-et-reclamations")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {threads.length} conversation{threads.length > 1 ? "s" : ""} ·{" "}
            {open} en cours · {waiting} sans réponse · {claims} réclamation
            {claims > 1 ? "s" : ""}
            {publicTickets.length > 0 && (
              <>
                {" "}
                ·{" "}
                <a href="#tickets-sans-compte" className="font-medium text-brand">
                  {publicTickets.length} ticket
                  {publicTickets.length > 1 ? "s" : ""} sans compte
                </a>
              </>
            )}
          </p>
        </div>

        <form action="/admin/support" className="flex flex-wrap gap-2">
          <select
            name="status"
            defaultValue={status}
            className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand"
          >
            <option value="">{text("support/tous-les-statuts")}</option>
            {Object.entries(SUPPORT_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <label className="flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs text-muted">
            <input
              type="checkbox"
              name="claim"
              value="1"
              defaultChecked={claimsOnly}
              className="size-4 rounded border-line"
            />
            {text("support/reclamations")}
          </label>
          <input
            name="search"
            defaultValue={search}
            placeholder={text("support/sujet-reference-colis")}
            className="h-10 w-full min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand sm:w-56 sm:flex-none"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Filtrer
          </button>
        </form>
      </div>

      {/* File des tickets ouverts sans compte (page publique, assistant). */}
      <section
        id="tickets-sans-compte"
        className="mt-8 rounded-xl border border-line bg-background/60 p-4"
      >
        <h2 className="text-sm font-semibold">
          Tickets sans compte
          <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-dark">
            {publicTickets.length}
          </span>
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {text("support/ouverts-depuis-la-page-de-connexion-la-page-da")}
          <span className="font-mono"> SUP-…</span> : toute réponse part aussi par
          e-mail à l’adresse laissée.{" "}
          <Link href="/login" className="font-medium text-brand hover:underline">
            {text("support/voir-la-page-publique")} page publique
          </Link>
        </p>

        {publicTickets.length === 0 ? (
          <p className="mt-3 rounded-xl border border-line bg-surface p-4 text-xs text-muted">
            {text("support/aucun-ticket-sans-compte-pour-ces-filtres")} ces filtres.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {publicTickets.map((ticket) => (
              <li
                key={ticket.id}
                className="rounded-xl border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-muted">
                    {ticket.reference}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${
                      STATUS_STYLES[ticket.status] ?? ""
                    }`}
                  >
                    {SUPPORT_STATUS_LABELS[ticket.status] ?? ticket.status}
                  </span>
                  <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium text-muted">
                    Sans compte
                  </span>
                  <span className="ml-auto text-[11px] text-muted">
                    {formatDate(ticket.createdAt)}
                  </span>
                </div>

                <h3 className="mt-1.5 text-sm font-semibold">{ticket.subject}</h3>
                <p className="text-[11px] text-muted">
                  {ticket.fullName} ·{" "}
                  <a href={`mailto:${ticket.email}`} className="hover:text-brand">
                    {ticket.email}
                  </a>
                  {ticket.phone ? ` · ${ticket.phone}` : ""}
                  {ticket.topic
                    ? ` · ${SUPPORT_TOPIC_LABELS[ticket.topic] ?? ticket.topic}`
                    : ""}
                </p>

                {ticket.question && (
                  <p className="mt-1 rounded bg-surface-2 px-2 py-1 text-[11px] text-muted">
                    Question posée à l’assistant : « {ticket.question} »
                  </p>
                )}

                <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                  {ticket.messages.map((message) => (
                    <li
                      key={message.id}
                      className={`rounded-lg px-2.5 py-1.5 text-xs ${
                        message.author === "CLIENT"
                          ? "bg-black/[0.03]"
                          : message.author === "INTERNAL"
                            ? "border border-dashed border-amber-300 bg-amber-500/15 text-amber-200"
                            : "bg-brand-soft text-brand-dark"
                      }`}
                    >
                      <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                        {message.author === "CLIENT"
                          ? ticket.fullName
                          : message.author === "INTERNAL"
                            ? "Note interne"
                            : (message.authorName ?? "Support")}
                      </span>
                      <span className="whitespace-pre-line">{message.body}</span>
                    </li>
                  ))}
                </ol>

                <PublicTicketReply ticket={ticket} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="mt-8 text-sm font-semibold">
        {text("support/conversations-des-clients-connectes")}
        <span className="ml-2 rounded-full bg-black/[0.04] px-2 py-0.5 text-[11px] font-medium text-muted">
          {threads.length}
        </span>
      </h2>

      {threads.length === 0 ? (
        <p className="mt-6 rounded-xl border border-line bg-surface p-5 text-sm text-muted">
          {text("support/aucune-conversation-pour-ces-filtres-les-clien")}
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {threads.map((thread) => (
            <li
              key={thread.id}
              className="rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-muted">
                  {thread.reference}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${
                    STATUS_STYLES[thread.status] ?? ""
                  }`}
                >
                  {SUPPORT_STATUS_LABELS[thread.status] ?? thread.status}
                </span>
                {thread.claim && (
                  <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                    {text("support/reclamation")}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-muted">
                  {formatDate(thread.createdAt)}
                </span>
              </div>

              <h2 className="mt-1.5 text-sm font-semibold">{thread.subject}</h2>
              <p className="text-[11px] text-muted">
                {thread.customerName} ·{" "}
                {SUPPORT_TOPIC_LABELS[thread.topic] ?? thread.topic}
                {thread.trackingNumber ? ` · ${thread.trackingNumber}` : ""}
              </p>

              <ol className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                {thread.messages.map((message) => (
                  <li
                    key={message.id}
                    className={`rounded-lg px-2.5 py-1.5 text-xs ${
                      message.author === "CLIENT"
                        ? "bg-black/[0.03]"
                        : message.author === "ASSISTANT"
                          ? "bg-surface-2 text-muted"
                          : message.author === "INTERNAL"
                            ? "border border-dashed border-amber-300 bg-amber-500/15 text-amber-200"
                            : "bg-brand-soft text-brand-dark"
                    }`}
                  >
                    <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                      {message.author === "CLIENT"
                        ? thread.customerName
                        : message.author === "ASSISTANT"
                          ? "Assistant (automatique)"
                          : message.author === "INTERNAL"
                            ? `Note interne · ${message.authorName ?? "Support"}`
                            : (message.authorName ?? "Support")}
                    </span>
                    <span className="whitespace-pre-line">{message.body}</span>
                  </li>
                ))}
              </ol>

              <StaffReplyForm thread={thread} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
