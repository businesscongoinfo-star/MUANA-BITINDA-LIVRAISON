"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { currentIdToken } from "@/lib/auth-token";
import {
  replyPublicTicket,
  SUPPORT_STATUS_LABELS,
  type PublicTicket,
} from "@/lib/api";

/**
 * Réponse de l'équipe à un ticket ouvert **sans compte**.
 *
 * Le visiteur n'a pas de session : sa seule preuve de suivi est la référence
 * `SUP-…`. Chaque réponse part donc aussi par e-mail à l'adresse qu'il a
 * laissée — c'est ce que fait l'API (`notifyReply`), pas ce composant.
 */
export function PublicTicketReply({ ticket }: { ticket: PublicTicket }) {
  const text = useAdminText();
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<PublicTicket["status"]>(ticket.status);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const token = await currentIdToken();
      if (!token) {
        setError(text("support/session-expiree-reconnectez-vous"));
        return;
      }
      if (message.trim().length === 0 && status === ticket.status) {
        setError(text("support/ecrivez-une-reponse-ou-changez-le-statut"));
        return;
      }

      try {
        await replyPublicTicket(
          ticket.id,
          {
            message: message.trim(),
            internalNote: note.trim() || undefined,
            status,
          },
          { token },
        );
        setMessage("");
        setNote("");
        setFeedback(
          message.trim()
            ? text("support/reponse-envoyee-au-visiteur-par-e-mail")
            : text("support/statut-mis-a-jour"),
        );
        router.refresh();
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : text("support/reponse-non-enregistree-pour-le-moment"),
        );
      }
    });
  }

  return (
    <form
      onSubmit={submit}
      className="mt-3 rounded-lg border border-line bg-surface p-3"
    >
      {feedback && (
        <p className="mb-2 rounded bg-emerald-50 p-2 text-[11px] text-emerald-800">
          {feedback}
        </p>
      )}
      {error && (
        <p className="mb-2 rounded bg-rose-50 p-2 text-[11px] text-rose-800">
          {error}
        </p>
      )}

      <label className="text-[11px] font-medium text-muted">
        Réponse au visiteur (envoyée par e-mail)
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={2}
          maxLength={4000}
          placeholder={text("support/bonjour-votre-colis-est-bloque-en-douane-a")}
          className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm outline-none focus:border-brand"
        />
      </label>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] font-medium text-muted">
          Note interne (jamais envoyée)
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            placeholder={text("support/constat-piece-a-reclamer")}
            className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="text-[11px] font-medium text-muted">
          {text("support/statut-du-ticket")}t du ticket
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as PublicTicket["status"])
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
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Envoi…" : text("support/enregistrer-la-reponse")}
      </button>
    </form>
  );
}
