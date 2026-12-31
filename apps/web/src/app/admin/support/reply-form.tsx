"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import {
  CLAIM_SEVERITY_LABELS,
  SUPPORT_STATUS_LABELS,
  type SupportThread,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { replyStaffThread } from "@/lib/api";

/**
 * Réponse de l'équipe à une conversation de support.
 *
 * Le message part avec le jeton de session du membre : la permission
 * `support.manage` est revérifiée côté API à chaque envoi. La note interne est
 * enregistrée dans le fil mais **filtrée** avant d'atteindre le client.
 */
export function StaffReplyForm({ thread }: { thread: SupportThread }) {
  const text = useAdminText();
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState(thread.status);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const token = await currentIdToken();
      if (!token) {
        setError(text("support/session-expiree-reconnectez-vous"));
        return;
      }
      if (message.trim().length === 0 && note.trim().length === 0) {
        setError(text("support/ecrivez-une-reponse-ou-une-note-interne"));
        return;
      }

      try {
        await replyStaffThread(
          thread.id,
          {
            message: message.trim(),
            internalNote: note.trim() || undefined,
            status,
          },
          { token },
        );
        setMessage("");
        setNote("");
        setFeedback(text("support/enregistre-le-client-a-ete-prevenu-si-vous-ave"));
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : text("support/reponse-non-enregistree-pour-le-moment"),
        );
      }
    });
  };

  return (
    <form onSubmit={submit} className="mt-3 rounded-lg border border-line bg-surface p-3">
      {feedback && (
        <p className="mb-2 rounded bg-emerald-500/15 p-2 text-[13px] text-emerald-300">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-2 rounded bg-rose-500/15 p-2 text-[13px] text-rose-300">
          {error}
        </p>
      )}

      <label className="text-[13px] font-medium text-muted">
        {text("support/reponse-au-client")}
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={2}
          maxLength={4000}
          placeholder={text("support/bonjour-nous-avons-verifie-avec-le-bureau-de")}
          className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-brand"
        />
      </label>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-[13px] font-medium text-muted">
          Note interne (jamais visible du client)
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            placeholder={text("support/constat-piece-manquante")}
            className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="text-[13px] font-medium text-muted">
          {text("support/statut-du-dossier")} du dossier
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as SupportThread["status"])
            }
            className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-sm outline-none focus:border-brand"
          >
            {Object.entries(SUPPORT_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold transition hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Envoi…" : text("support/enregistrer-la-reponse")}
      </button>

      {thread.claim && (
        <p className="mt-2 text-[13px] text-rose-300">
          Réclamation · gravité {CLAIM_SEVERITY_LABELS[thread.claim.severity]}
          {thread.claim.claimedAmount
            ? ` · montant demandé ${thread.claim.claimedAmount} ${thread.claim.currency ?? ""}`
            : ""}
        </p>
      )}
    </form>
  );
}
