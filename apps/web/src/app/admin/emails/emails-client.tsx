"use client";

import { useActionState, useState } from "react";
import { card, ghost, input } from "@/app/fournisseur/styles";
import { FilterTabs } from "@/app/fournisseur/ui";
import type { ActionState } from "@/lib/action-state";
import type { MailEntry } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { mailReason } from "@/lib/mail-failure";
import { Feedback } from "../integrations/feedback";
import { flushQueue, resend } from "./actions";

const initial: ActionState = { error: null, ok: null };

const GROUPS = {
  all: null,
  sent: ["SENT", "DELIVERED"],
  waiting: ["WAITING", "SENDING"],
  failed: ["FAILED", "REDIRECTED"],
} as const;
type Group = keyof typeof GROUPS;

const inGroup = (mail: MailEntry, group: Group) =>
  GROUPS[group] === null || (GROUPS[group] as readonly string[]).includes(mail.status);

const STYLES: Record<MailEntry["status"], string> = {
  SENT: "bg-emerald-500/15 text-ok",
  DELIVERED: "bg-emerald-500/15 text-ok",
  WAITING: "bg-amber-500/15 text-warn",
  SENDING: "bg-sky-500/15 text-info",
  REDIRECTED: "bg-amber-500/15 text-warn",
  FAILED: "bg-rose-500/15 text-danger",
};

/** Ce qui est parti, ce qui attend, ce qui a échoué et pourquoi. */
export function MailJournal({ mails }: { mails: MailEntry[] }) {
  const text = useAdminText();
  const [group, setGroup] = useState<Group>("all");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(30);
  const [flushed, flush, flushing] = useActionState(flushQueue, initial);
  const term = search.trim().toLowerCase();
  const found = mails.filter(
    (mail) => inGroup(mail, group) && `${mail.to} ${mail.subject}`.toLowerCase().includes(term),
  );
  const tabs = (Object.keys(GROUPS) as Group[]).map((id) => ({
    id,
    label: text(`emails/onglet-${id}`),
    count: mails.filter((mail) => inGroup(mail, id)).length,
  }));

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold normal-case">{text("emails/journal")}</h2>
          <p className="mt-0.5 max-w-xl text-sm text-muted">{text("emails/journal-aide")}</p>
        </div>
        {mails.some((mail) => mail.status === "WAITING") && (
          <form action={flush}>
            <button type="submit" disabled={flushing} className={ghost}>
              {flushing ? "…" : text("emails/relancer")}
            </button>
          </form>
        )}
      </div>
      <Feedback state={flushed} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <FilterTabs items={tabs} value={group} onChange={setGroup} />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={text("emails/chercher")}
          aria-label={text("emails/chercher")}
          className={`${input} mt-0 sm:w-72`}
        />
      </div>

      {found.length === 0 ? (
        <p className={`${card} mt-4 p-6 text-sm text-muted`}>{text("emails/vide")}</p>
      ) : (
        <ul className={`${card} mt-4 divide-y divide-line`}>
          {found.slice(0, shown).map((mail) => (
            <MailLine key={mail.id} mail={mail} />
          ))}
        </ul>
      )}
      {found.length > shown && (
        <button type="button" onClick={() => setShown(shown + 30)} className={`${ghost} mt-4`}>
          {text("emails/suite")}
        </button>
      )}
    </section>
  );
}

function MailLine({ mail }: { mail: MailEntry }) {
  const text = useAdminText();
  const locale = useLocale();
  const [state, action, busy] = useActionState(resend, initial);
  const when = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  const problem = mail.status !== "SENT" && mail.status !== "DELIVERED" && mail.error;

  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[15px] font-medium [overflow-wrap:anywhere]">{mail.subject}</p>
        <p className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">
          {text(`emails/rubrique-${mail.category}`)}, {mail.to}
        </p>
        {problem && <p className="mt-1 text-sm text-danger">{mailReason(text, mail)}</p>}
        <Feedback state={state} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <time dateTime={mail.createdAt}>{when(mail.createdAt)}</time>
        <span className={`rounded-md px-2 py-1 text-xs font-semibold ${STYLES[mail.status]}`}>
          {text(`emails/etat-${mail.status}`)}
        </span>
        {mail.canResend && (
          <form action={action}>
            <input type="hidden" name="id" value={mail.id} />
            <button type="submit" disabled={busy} className={ghost}>
              {busy ? "…" : text("emails/renvoyer")}
            </button>
          </form>
        )}
      </div>
    </li>
  );
}
