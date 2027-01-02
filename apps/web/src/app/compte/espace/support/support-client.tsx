"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import {
  askAssistant,
  CLAIM_SEVERITY_LABELS,
  ApiError,
  openSupportThread,
  replySupportThread,
  SUPPORT_STATUS_LABELS,
  SUPPORT_TOPIC_LABELS,
  type AssistantAnswer,
  type Shipment,
  type SupportThread,
  type SupportThreadInput,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
/**
 * Passerelle locale vers les routes de support.
 *
 * Le formulaire se comporte comme une action serveur (état d'erreur, envoi en
 * attente) sans en être une : les appels partent du navigateur avec le jeton
 * Firebase courant, ce qui garde l'interactivité (messages ajoutés sans
 * rechargement) et évite de faire transiter une session par un formulaire.
 */
type SupportOutcome = { thread?: SupportThread; error: string | null };
type SupportActionState = { error: string | null; ok: string | null };

async function openThread(
  input: SupportThreadInput,
  caller: { token: string },
): Promise<SupportOutcome> {
  if (!caller.token) return { error: "Session expirée : reconnectez-vous." };
  if (input.subject.trim().length < 2) return { error: "Indiquez un sujet." };
  if (input.message.trim().length < 2) {
    return { error: "Décrivez votre demande en quelques mots." };
  }

  try {
    const thread = await openSupportThread(
      { ...input, subject: input.subject.trim(), message: input.message.trim() },
      caller,
    );
    return { thread, error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Conversation non enregistrée pour le moment.",
    };
  }
}

async function replyThread(
  id: string,
  message: string,
  caller: { token: string },
): Promise<SupportOutcome> {
  if (!caller.token) return { error: "Session expirée : reconnectez-vous." };
  if (!id || message.trim().length === 0) {
    return { error: "Écrivez un message avant d’envoyer." };
  }
  try {
    const thread = await replySupportThread(id, message.trim(), caller);
    return { thread, error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError ? cause.message : "Message non envoyé pour le moment.",
    };
  }
}

/**
 * Jeton de session côté navigateur.
 *
 * Les appels interactifs (assistant, réponse dans un fil) partent du client :
 * c'est le SDK Firebase qui fournit le jeton, jamais un cookie lu en
 * JavaScript. Sans session valide, l'API répond 401 et l'écran l'affiche.
 */
async function sessionToken(): Promise<{ token: string }> {
  const token = await currentIdToken();
  if (!token) throw new Error("Session expirée");
  return { token };
}

/**
 * Support de l'espace client.
 *
 * Trois blocs : l'assistant (réponses immédiates, sourcées), l'ouverture d'une
 * conversation ou d'une réclamation, et le fil de discussion avec l'équipe.
 *
 * L'assistant se présente pour ce qu'il est : un aide-mémoire automatique, pas
 * un agent. Ses réponses sont calculées à partir des colis réels et il passe
 * la main dès qu'il ne sait pas.
 */

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-blue-500/15 text-blue-300 ring-blue-200",
  PENDING: "bg-amber-500/15 text-amber-300 ring-amber-200",
  RESOLVED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
};

const STARTERS = [
  "Où est mon colis ?",
  "Combien coûte un envoi de 10 kg ?",
  "Mon carton est arrivé abîmé",
  "Comment demander une collecte ?",
];

export function SupportPanel({
  threads,
  shipments,
}: {
  threads: SupportThread[];
  shipments: Shipment[];
}) {
  const [active, setActive] = useState<SupportThread | null>(threads[0] ?? null);
  const [composing, setComposing] = useState(threads.length === 0);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
      <div className="space-y-5">
        <AssistantCard activeThread={active} />

        {composing ? (
          <ThreadForm
            shipments={shipments}
            onCreated={(thread) => {
              setActive(thread);
              setComposing(false);
            }}
            onCancel={threads.length > 0 ? () => setComposing(false) : undefined}
          />
        ) : (
          <ThreadList
            threads={threads}
            active={active}
            onSelect={setActive}
            onNew={() => setComposing(true)}
          />
        )}
      </div>

      <div>
        {active ? (
          <ThreadView thread={active} />
        ) : (
          <div className="rounded-xl border border-dashed border-line bg-surface p-5 text-sm text-muted">
            <h3 className="text-sm font-semibold text-foreground">
              Vos conversations
            </h3>
            <p className="mt-1 text-xs leading-relaxed">
              Ouvrez une conversation pour poser une question à l’équipe ou
              déclarer une réclamation. Chaque dossier reçoit une référence
              <span className="font-mono"> SUP-…</span> que vous pouvez citer au
              téléphone.
            </p>
            <p className="mt-3 text-xs leading-relaxed">
              L’assistant ci-contre répond tout de suite sur vos colis ; pour un
              litige, un remboursement ou un accord commercial, c’est l’équipe
              qui décide.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Assistant                                                                  */
/* -------------------------------------------------------------------------- */

function AssistantCard({
  activeThread,
}: {
  activeThread: SupportThread | null;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const ask = (value: string) => {
    const text = value.trim();
    if (text.length < 2) return;
    setQuestion(text);
    setError(null);
    startTransition(async () => {
      try {
        // La réponse est aussi consignée dans la conversation ouverte, pour
        // qu'un agent reprenne le fil sans redemander le contexte.
        const result = await askAssistant(
          text,
          await sessionToken(),
          activeThread?.id,
        );
        setAnswer(result);
      } catch {
        setError(
          "L’assistant ne répond pas pour le moment. Ouvrez une conversation : l’équipe vous répondra.",
        );
      }
    });
  };

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <header className="flex items-center gap-2 border-b border-line bg-brand-soft/50 px-4 py-3">
        <span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-bold">
          NTP
        </span>
        <div>
          <h3 className="text-sm font-semibold">Assistant NTP</h3>
          <p className="text-[13px] text-muted">
            Aide automatique — pas un agent. Il lit vos colis, jamais d’autres.
          </p>
        </div>
      </header>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => ask(starter)}
              disabled={pending}
              className="rounded-full border border-line px-2.5 py-1 text-[13px] text-muted transition hover:border-brand hover:text-brand-dark disabled:opacity-50"
            >
              {starter}
            </button>
          ))}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask(question);
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Posez votre question : colis, délai, paiement…"
            className="h-10 min-h-10 flex-1 rounded-lg border border-line bg-background px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          <button
            type="submit"
            disabled={pending || question.trim().length < 2}
            className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold transition hover:bg-brand-dark disabled:opacity-50"
          >
            {pending ? "…" : "Demander"}
          </button>
        </form>

        {error && (
          <p role="alert" className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
            {error}
          </p>
        )}

        {answer && (
          <div className="rounded-xl border border-line bg-background p-3">
            <p className="whitespace-pre-line text-sm leading-relaxed">
              {answer.answer}
            </p>

            {answer.sources.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
                {answer.sources.map((source) => (
                  <a
                    key={source.href}
                    href={source.href}
                    className="font-medium text-brand hover:underline"
                  >
                    {source.label} →
                  </a>
                ))}
              </p>
            )}

            {answer.suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {answer.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => ask(suggestion)}
                    className="rounded-full bg-black/[0.04] px-2.5 py-1 text-[13px] font-medium text-muted transition hover:text-brand-dark"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            {answer.handoff && (
              <p className="mt-2 rounded-lg bg-amber-500/15 p-2 text-[13px] leading-relaxed text-amber-200">
                Cette question demande une décision de l’équipe : ouvrez une
                conversation ci-dessous, elle sera traitée par un agent.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Nouvelle conversation                                                      */
/* -------------------------------------------------------------------------- */

function ThreadForm({
  shipments,
  onCreated,
  onCancel,
}: {
  shipments: Shipment[];
  onCreated: (thread: SupportThread) => void;
  onCancel?: () => void;
}) {
  const text = useAdminText();
  const [state, setState] = useState<SupportActionState>({
    error: null,
    ok: null,
  });
  const [isClaim, setIsClaim] = useState(false);
  const [shipmentId, setShipmentId] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState({ error: null, ok: null });

    startTransition(async () => {
      const result = await openThread(
        {
          subject: String(form.get("subject") ?? ""),
          message: String(form.get("message") ?? ""),
          topic: String(form.get("topic") ?? "AUTRE"),
          shipmentId: shipmentId || undefined,
          claim: isClaim,
          severity: isClaim
            ? (String(form.get("severity") ?? "NORMAL") as
                | "LOW"
                | "NORMAL"
                | "HIGH")
            : undefined,
          claimedAmount: isClaim
            ? String(form.get("claimedAmount") ?? "") || undefined
            : undefined,
          currency: isClaim ? "XAF" : undefined,
        },
        await sessionToken(),
      );

      if (result.error || !result.thread) {
        setState({ error: result.error ?? "Envoi impossible.", ok: null });
        return;
      }
      onCreated(result.thread);
    });
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{text("support/nouvelle-conversation")}</h3>
          <p className="mt-1 text-xs text-muted">
            Une question ou une réclamation : l’équipe répond dans ce fil, et
            vous recevez un e-mail à chaque réponse.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="shrink-0 text-xs text-muted underline hover:text-foreground"
          >
            Annuler
          </button>
        )}
      </div>

      {state.error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
          {state.error}
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Sujet *
          <input
            name="subject"
            required
            minLength={2}
            maxLength={120}
            placeholder="Carton abîmé à la réception"
            className={inputClass}
          />
        </label>

        <label className="text-xs font-medium text-muted">
          Catégorie
          <select name="topic" defaultValue="COLIS" className={inputClass}>
            {Object.entries(SUPPORT_TOPIC_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-medium text-muted">
          Colis concerné
          <select
            value={shipmentId}
            onChange={(event) => setShipmentId(event.target.value)}
            className={inputClass}
          >
            <option value="">{text("support/aucun-colis-en-particulier")}</option>
            {shipments.map((shipment) => (
              <option key={shipment.id} value={shipment.id}>
                {shipment.trackingNumber} — {shipment.destinationCity ?? shipment.destinationCountry}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-medium text-muted sm:col-span-2">
          Message *
          <textarea
            name="message"
            required
            minLength={2}
            maxLength={4000}
            rows={4}
            placeholder="Décrivez ce qui se passe, avec les détails utiles (date, contenu, personne rencontrée)."
            className={inputClass}
          />
        </label>

        <label className="flex items-start gap-2 text-xs font-medium text-muted sm:col-span-2">
          <input
            type="checkbox"
            checked={isClaim}
            onChange={(event) => setIsClaim(event.target.checked)}
            className="mt-0.5 size-4 rounded border-line"
          />
          <span>
            Il s’agit d’une <strong>réclamation</strong> (litige, avarie, perte)
            <span className="block text-[13px] font-normal">
              Elle reçoit une référence propre et un suivi par l’équipe support.
            </span>
          </span>
        </label>

        {isClaim && (
          <>
            <label className="text-xs font-medium text-muted">
              Gravité
              <select name="severity" defaultValue="NORMAL" className={inputClass}>
                {Object.entries(CLAIM_SEVERITY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-muted">
              Montant réclamé (FCFA, facultatif)
              <input
                name="claimedAmount"
                inputMode="numeric"
                placeholder="50 000"
                className={inputClass}
              />
            </label>
          </>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold transition hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Envoi…" : isClaim ? "Envoyer la réclamation" : "Envoyer"}
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Liste et fil                                                               */
/* -------------------------------------------------------------------------- */

function ThreadList({
  threads,
  active,
  onSelect,
  onNew,
}: {
  threads: SupportThread[];
  active: SupportThread | null;
  onSelect: (thread: SupportThread) => void;
  onNew: () => void;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold">
          Mes conversations{" "}
          <span className="font-normal text-muted">({threads.length})</span>
        </h3>
        <button
          type="button"
          onClick={onNew}
          className="rounded-lg border border-brand/30 bg-brand/5 px-2.5 py-1.5 text-[13px] font-semibold text-brand-dark transition hover:bg-brand/10"
        >
          + Nouvelle
        </button>
      </header>

      <ul className="divide-y divide-line">
        {threads.map((thread) => (
          <li key={thread.id}>
            <button
              type="button"
              onClick={() => onSelect(thread)}
              className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition ${
                active?.id === thread.id ? "bg-brand-soft/60" : "hover:bg-black/[0.02]"
              }`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] text-muted">
                  {thread.reference}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                    STATUS_STYLES[thread.status] ?? ""
                  }`}
                >
                  {SUPPORT_STATUS_LABELS[thread.status] ?? thread.status}
                </span>
                {thread.claim && (
                  <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300">
                    Réclamation
                  </span>
                )}
              </span>
              <span className="text-sm font-medium">{thread.subject}</span>
              <span className="text-[13px] text-muted">
                {thread.messages.length} message
                {thread.messages.length > 1 ? "s" : ""}
                {thread.trackingNumber ? ` · ${thread.trackingNumber}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ThreadView({ thread }: { thread: SupportThread }) {
  const [messages, setMessages] = useState(thread.messages);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (message.length === 0) return;
    setError(null);

    startTransition(async () => {
      const result = await replyThread(thread.id, message, await sessionToken());
      if (result.error || !result.thread) {
        setError(result.error ?? "Message non envoyé.");
        return;
      }
      setMessages(result.thread.messages);
      setDraft("");
    });
  };

  return (
    <section className="flex h-full flex-col rounded-xl border border-line bg-surface">
      <header className="border-b border-line px-4 py-3">
        <p className="font-mono text-[13px] text-muted">{thread.reference}</p>
        <h3 className="text-sm font-semibold">{thread.subject}</h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          {SUPPORT_TOPIC_LABELS[thread.topic] ?? thread.topic}
          {thread.trackingNumber ? ` · ${thread.trackingNumber}` : ""}
          <span
            className={`rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ${
              STATUS_STYLES[thread.status] ?? ""
            }`}
          >
            {SUPPORT_STATUS_LABELS[thread.status] ?? thread.status}
          </span>
        </p>
        {thread.claim && (
          <p className="mt-1 text-[13px] text-rose-300">
            Réclamation · gravité {CLAIM_SEVERITY_LABELS[thread.claim.severity]}
            {thread.claim.claimedAmount
              ? ` · montant demandé ${thread.claim.claimedAmount} ${thread.claim.currency ?? ""}`
              : ""}
          </p>
        )}
      </header>

      <ol className="flex-1 space-y-3 overflow-y-auto px-4 py-4" style={{ maxHeight: 420 }}>
        {/* L'API filtre déjà les notes internes ; ce tri est une ceinture en
            plus, au cas où un fil cacherait une entrée mal enveloppée. */}
        {messages
          .filter((message) => message.author !== "INTERNAL")
          .map((message) => {
          const mine = message.author === "CLIENT";
          return (
            <li
              key={message.id}
              className={`max-w-[92%] rounded-xl px-3 py-2 text-sm ${
                mine
                  ? "ml-auto bg-brand"
                  : message.author === "ASSISTANT"
                    ? "bg-black/[0.03] text-foreground"
                    : "bg-brand-soft text-brand-dark"
              }`}
            >
              <p className="mb-1 text-xs font-semibold opacity-70">
                {mine
                  ? "Vous"
                  : message.author === "ASSISTANT"
                    ? "Assistant NTP"
                    : (message.authorName ?? "Support")}
              </p>
              <p className="whitespace-pre-line leading-relaxed">{message.body}</p>
              <p className="mt-1 text-xs opacity-60">
                {new Date(message.createdAt).toLocaleString("fr-FR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </p>
            </li>
          );
        })}
      </ol>

      <form onSubmit={send} className="border-t border-line p-3">
        {error && (
          <p role="alert" className="mb-2 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={2}
            maxLength={4000}
            placeholder="Écrire à l’équipe…"
            className="flex-1 rounded-lg border border-line bg-background px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          <button
            type="submit"
            disabled={pending || draft.trim().length === 0}
            className="self-end rounded-lg bg-brand px-3 py-2 text-sm font-semibold transition hover:bg-brand-dark disabled:opacity-50"
          >
            {pending ? "…" : "Envoyer"}
          </button>
        </div>
      </form>
    </section>
  );
}
