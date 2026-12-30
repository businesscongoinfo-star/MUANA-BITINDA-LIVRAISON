"use client";

import { useActionState, useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { FilterTabs, Notice } from "@/app/fournisseur/ui";
import type { ActionState } from "@/lib/action-state";
import type { IntegrationsStatus, MailEntry } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { mailReason } from "@/lib/mail-failure";
import { flushQueue, resend, saveMail, testMail } from "./actions";

const initial: ActionState = { error: null, ok: null };

const PROVIDERS = {
  brevo: { name: "Brevo", keys: "https://app.brevo.com/settings/keys/api" },
  resend: { name: "Resend", keys: "https://resend.com/api-keys" },
  smtp: { name: "SMTP", keys: "" },
};

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-3 text-sm text-danger">{state.error}</p>;
  if (state.ok) return <p role="status" className="mt-3 text-sm text-ok">{state.ok}</p>;
  return null;
}

/** Fournisseur, expéditeur, adresses, puis un envoi réel pour vérifier. */
export function MailService({ status }: { status: IntegrationsStatus["email"] }) {
  const text = useAdminText();
  const { saved } = status;
  const [provider, setProvider] = useState(saved.provider ?? "brevo");
  const [state, save, saving] = useActionState(saveMail, initial);
  const [tested, test, testing] = useActionState(testMail, initial);
  const keySaved = saved.apiKeySet && provider === saved.provider;

  return (
    <section className="space-y-4">
      {!status.configured && <Notice>{text("emails/etat-aucun")}</Notice>}
      {status.configured && status.sandbox && <Notice>{text("emails/etat-test")}</Notice>}
      {status.configured && !status.sandbox && (
        <Notice tone="ok">
          {text("emails/etat-pret")} {PROVIDERS[status.provider ?? "smtp"].name}, {status.from}
        </Notice>
      )}

      <div className={`${card} p-5`}>
        <h2 className={cardTitle}>{text("emails/service")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          {text(provider === "brevo" ? "emails/aide-brevo" : "emails/aide-resend")}{" "}
          <a
            href={PROVIDERS[provider].keys}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-brand-dark underline"
          >
            {text("emails/creer-cle")}
          </a>
        </p>
        <form action={save} className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className={fieldLabel}>{text("integrations/fournisseur")}</span>
              <select
                name="provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value as "brevo" | "resend")}
                className={input}
              >
                <option value="brevo">Brevo</option>
                <option value="resend">Resend</option>
              </select>
            </label>
            <label key={provider}>
              <span className={fieldLabel}>{text("integrations/cle-api")}</span>
              <input
                name="apiKey"
                type="password"
                autoComplete="new-password"
                required={!keySaved}
                placeholder={keySaved ? text("integrations/deja-enregistree") : ""}
                className={input}
              />
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/expediteur")}</span>
              <input
                name="fromEmail"
                type="email"
                required
                defaultValue={saved.fromEmail}
                className={input}
              />
              <span className="mt-1 block text-sm text-muted">{text("emails/expediteur-aide")}</span>
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/nom")}</span>
              <input
                name="fromName"
                defaultValue={saved.fromName || "NATAPHIL GLOBAL LOGISTICS"}
                maxLength={80}
                className={input}
              />
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/reponse")}</span>
              <input name="replyTo" type="email" defaultValue={saved.replyTo} className={input} />
              <span className="mt-1 block text-sm text-muted">{text("emails/reponse-aide")}</span>
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/equipe")}</span>
              <input name="teamEmail" type="email" defaultValue={saved.teamEmail} className={input} />
              <span className="mt-1 block text-sm text-muted">{text("emails/equipe-aide")}</span>
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className={button}>
              {saving ? "…" : text("emails/enregistrer")}
            </button>
            {saved.apiKeySet && (
              <button
                type="submit"
                name="intent"
                value="disconnect"
                formNoValidate
                disabled={saving}
                className={ghost}
              >
                {text("emails/deconnecter")}
              </button>
            )}
          </div>
          <Feedback state={state} />
        </form>

        <form action={test} className="mt-6 border-t border-line pt-5">
          <h3 className="text-[15px] font-semibold normal-case">{text("emails/test")}</h3>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <label className="min-w-52 flex-1">
              <span className={fieldLabel}>{text("emails/test-adresse")}</span>
              <input name="to" type="email" required className={input} />
            </label>
            <button type="submit" disabled={testing || !status.configured} className={ghost}>
              {testing ? "…" : text("emails/test-envoyer")}
            </button>
          </div>
          <Feedback state={tested} />
        </form>
      </div>
    </section>
  );
}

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
