"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import type { ActionState } from "@/lib/action-state";
import type { NewsletterCampaign, NewsletterList } from "@/lib/api";
import { dateLocale, fill } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { Feedback } from "../integrations/feedback";
import { changeCampaign, composeNewsletter, type DraftState } from "./actions";
import { keepForm } from "@/lib/keep-form";

const LISTS = ["customers", "shops", "subscribers"] as const;
const EMPTY = { subject: "", body: "", buttonLabel: "", buttonUrl: "" };

/** Rédaction à gauche, message réel à droite, campagnes dessous. */
export function NewsletterDesk({
  groups,
  campaigns,
  ready,
}: {
  groups: Record<NewsletterList, number>;
  campaigns: NewsletterCampaign[];
  ready: boolean;
}) {
  const text = useAdminText();
  const [draft, setDraft] = useState(EMPTY);
  const top = useRef<HTMLElement>(null);

  return (
    <>
      <section ref={top} className="mt-6 scroll-mt-24">
        <Composer draft={draft} setDraft={setDraft} groups={groups} ready={ready} />
      </section>
      <Campaigns
        campaigns={campaigns}
        reuse={({ subject, body }) => {
          setDraft({ ...EMPTY, subject, body });
          top.current?.scrollIntoView({ block: "start" });
        }}
      />
      {campaigns.length === 0 && (
        <p className={`${card} mt-3 p-6 text-sm text-muted`}>{text("newsletter/aucune")}</p>
      )}
    </>
  );
}

const initial: DraftState = { error: null, ok: null };

function Composer({
  draft,
  setDraft,
  groups,
  ready,
}: {
  draft: typeof EMPTY;
  setDraft: (draft: typeof EMPTY) => void;
  groups: Record<NewsletterList, number>;
  ready: boolean;
}) {
  const text = useAdminText();
  const [state, compose, busy] = useActionState(composeNewsletter, initial);
  // Toute retouche après « Préparer » oblige à recompter : on ne confirme que
  // ce qui vient d'être relu.
  const [touched, setTouched] = useState<DraftState | null>(null);
  const confirming = state.ready !== undefined && touched !== state;
  const [lists, setLists] = useState<NewsletterList[]>(["customers"]);

  const edit = (key: keyof typeof EMPTY) => ({
    name: key,
    value: draft[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft({ ...draft, [key]: event.target.value });
      setTouched(state);
    },
  });

  return (
    <form
      action={compose} onSubmit={keepForm(compose)}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div className={`${card} p-5 sm:p-6`}>
        <h2 className={cardTitle}>{text("newsletter/ecrire")}</h2>

        <fieldset className="mt-4">
          <legend className={fieldLabel}>{text("newsletter/a-qui")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {LISTS.map((list) => (
              <label
                key={list}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 text-sm has-checked:border-brand has-checked:bg-brand-soft"
              >
                <input
                  type="checkbox"
                  name="audience"
                  value={list}
                  checked={lists.includes(list)}
                  onChange={(event) => {
                    setLists(
                      event.target.checked ? [...lists, list] : lists.filter((item) => item !== list),
                    );
                    setTouched(state);
                  }}
                  className="size-4 accent-[var(--brand)]"
                />
                {text(`newsletter/liste-${list}`)}
                <span className="font-semibold tabular-nums">{groups[list]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-4 block">
          <span className={fieldLabel}>{text("newsletter/objet")}</span>
          <input
            {...edit("subject")}
            maxLength={160}
            placeholder={text("newsletter/nouveaux-departs-vers-dubai-en-janvier")}
            className={input}
          />
        </label>
        <label className="mt-4 block">
          <span className={fieldLabel}>{text("newsletter/message")}</span>
          <textarea {...edit("body")} rows={9} maxLength={8000} className={`${input} leading-relaxed`} />
          <span className="mt-1 block text-sm text-muted">{text("newsletter/paragraphe")}</span>
        </label>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label>
            <span className={fieldLabel}>{text("newsletter/bouton")}</span>
            <input
              {...edit("buttonLabel")}
              maxLength={60}
              placeholder={text("newsletter/bouton-defaut")}
              className={input}
            />
          </label>
          <label>
            <span className={fieldLabel}>{text("newsletter/lien")}</span>
            <input {...edit("buttonUrl")} type="url" maxLength={500} placeholder="https://" className={input} />
          </label>
        </div>
        <label className="mt-4 flex items-center gap-3 text-[15px]">
          <input
            type="checkbox"
            name="announce"
            defaultChecked
            className="size-5 accent-[var(--brand)]"
          />
          {text("newsletter/annonce")}
        </label>

        <div className="mt-6 flex flex-wrap gap-3">
          {confirming ? (
            <>
              <button
                type="submit"
                name="intent"
                value="send"
                disabled={busy || !ready}
                className={button}
              >
                {busy
                  ? "…"
                  : state.ready === 1
                    ? text("newsletter/confirmer-un")
                    : fill(text("newsletter/confirmer"), { n: state.ready ?? 0 })}
              </button>
              <button type="button" onClick={() => setTouched(state)} className={ghost}>
                {text("newsletter/modifier")}
              </button>
            </>
          ) : (
            <>
              <button type="submit" name="intent" value="prepare" disabled={busy} className={button}>
                {busy ? "…" : text("newsletter/preparer")}
              </button>
              <button type="submit" name="intent" value="preview" disabled={busy} className={ghost}>
                {text("newsletter/apercu")}
              </button>
            </>
          )}
        </div>
        <Feedback state={state} />
      </div>

      <div className={`${card} overflow-hidden`}>
        {state.html ? (
          // Bac à sable sans aucun droit : ni script, ni formulaire, ni navigation.
          <iframe
            title={text("newsletter/apercu")}
            sandbox=""
            srcDoc={state.html}
            className="h-[520px] w-full bg-white"
          />
        ) : (
          <p className="grid h-64 place-items-center px-6 text-center text-sm text-muted xl:h-[520px]">
            {text("newsletter/apercu-vide")}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3 border-t border-line p-4">
          <label className="min-w-52 flex-1">
            <span className={fieldLabel}>{text("newsletter/essai")}</span>
            <input name="to" type="email" maxLength={160} autoComplete="email" className={input} />
          </label>
          <button type="submit" name="intent" value="test" disabled={busy || !ready} className={ghost}>
            {text("newsletter/essai-envoyer")}
          </button>
        </div>
      </div>
    </form>
  );
}

function Campaigns({
  campaigns,
  reuse,
}: {
  campaigns: NewsletterCampaign[];
  reuse: (campaign: NewsletterCampaign) => void;
}) {
  const text = useAdminText();
  const router = useRouter();
  const sending = campaigns.some((campaign) => campaign.status === "sending");

  // L'envoi tourne sur le serveur : on relit tant qu'une campagne est en route.
  useEffect(() => {
    if (!sending) return;
    const timer = window.setInterval(() => router.refresh(), 5_000);
    return () => window.clearInterval(timer);
  }, [sending, router]);

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold normal-case">{text("newsletter/campagnes")}</h2>
      {campaigns.length > 0 && (
        <ul className={`${card} mt-3 divide-y divide-line`}>
          {campaigns.map((campaign) => (
            <CampaignRow key={campaign.id} campaign={campaign} reuse={() => reuse(campaign)} />
          ))}
        </ul>
      )}
    </section>
  );
}

const quiet: ActionState = { error: null, ok: null };

function CampaignRow({ campaign, reuse }: { campaign: NewsletterCampaign; reuse: () => void }) {
  const text = useAdminText();
  const locale = useLocale();
  const [state, change, busy] = useActionState(changeCampaign, quiet);
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-[15px] font-semibold [overflow-wrap:anywhere]">{campaign.subject}</p>
          <p className="mt-0.5 text-sm text-muted">
            {campaign.createdAt &&
              new Intl.DateTimeFormat(dateLocale(locale), {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(campaign.createdAt))}
          </p>
          <p className="mt-1 text-sm">
            {campaign.status === "sending" ? (
              <span className="text-info">{text("newsletter/en-cours")}</span>
            ) : (
              fill(text("newsletter/bilan"), { sent: campaign.sent, total: campaign.audience })
            )}
            {campaign.failed > 0 && (
              <span className="ml-2 text-danger">
                {fill(text("newsletter/echecs"), { n: campaign.failed })}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reuse} className={ghost}>
            {text("newsletter/reutiliser")}
          </button>
          <form action={change}>
            <input type="hidden" name="id" value={campaign.id} />
            <input type="hidden" name="announce" value={campaign.announce ? "0" : "1"} />
            <button type="submit" disabled={busy} className={ghost}>
              {text(campaign.announce ? "newsletter/annonce-retirer" : "newsletter/annonce-remettre")}
            </button>
          </form>
          <form action={change}>
            <input type="hidden" name="id" value={campaign.id} />
            <input type="hidden" name="intent" value="delete" />
            <ConfirmSubmit
              label={text("newsletter/supprimer")}
              question={text("newsletter/supprimer-sur")}
              busy={busy}
            />
          </form>
        </div>
      </div>
      <Feedback state={state} />
    </li>
  );
}
