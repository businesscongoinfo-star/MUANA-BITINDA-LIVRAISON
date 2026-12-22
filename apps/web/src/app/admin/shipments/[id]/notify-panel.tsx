"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  resendNotification,
  type NotificationEntry,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { explainMailFailure, mailFailureReason } from "@/lib/mail-failure";

/**
 * Notifications client d'une expédition.
 *
 * - résume ce qui est parti (e-mail / SMS, succès, échec, simulation) ;
 * - permet de renvoyer manuellement au client, par e-mail ou par SMS.
 */
export function NotifyPanel({
  shipmentId,
  history,
  recipientEmail,
  recipientPhone,
  ownerEmail,
  notifyEmail,
}: {
  shipmentId: string;
  history: NotificationEntry[];
  recipientEmail: string | null;
  recipientPhone: string;
  /** E-mail du propriétaire saisi au dépôt. */
  ownerEmail?: string | null;
  /** Adresse qui a réellement reçu le message automatique. */
  notifyEmail?: string | null;
}) {
  const text = useAdminText();
  const router = useRouter();
  const [busy, setBusy] = useState<"email" | "sms" | "both" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const done = history.filter((entry) => entry.status === "sent");
  const last = history[0];
  const failed = history.find((entry) => entry.status === "failed");

  async function resend(channel: "email" | "sms" | "both") {
    setBusy(channel);
    setError(null);
    setMessage(null);
    try {
      const token = await currentIdToken();
      if (!token) {
        setError(text("shipments-[id]/session-expiree-reconnectez-vous"));
        return;
      }

      const report = await resendNotification(shipmentId, channel, { token });
      const sent = [
        report.email?.status === "sent" ? "e-mail" : null,
        report.sms?.status === "sent" ? "SMS" : null,
      ].filter(Boolean);

      if (sent.length > 0) {
        setMessage(`Envoyé au client : ${sent.join(" + ")}.`);
      } else if (
        report.email?.status === "skipped" ||
        report.sms?.status === "skipped"
      ) {
        setMessage(
          text("shipments-[id]/aucun-transport-configure-lenvoi-a-ete-simule"),
        );
      } else {
        const help = explainMailFailure({
          reason: report.email?.reason,
          error: report.email?.error,
          to: recipientEmail,
          deliveredTo: report.email?.to,
        });
        setError(
          `${help.title} — ${help.detail} ${help.action}` ||
            report.sms?.error ||
            text("shipments-[id]/lenvoi-a-echoue-verifiez-les-coordonnees-du-cl"),
        );
      }
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Envoi impossible pour le moment.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{text("shipments/[id]/notifications-client")}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {done.length > 0
              ? `${done.length} message${done.length > 1 ? "s" : ""} envoyé${done.length > 1 ? "s" : ""} au client`
              : text("shipments-[id]/aucun-message-envoye-pour-cette-expedition")}
            {last ? ` · dernier le ${humanDate(last.createdAt)}` : ""}
          </p>
        </div>
      </div>

      <dl className="mt-3 grid gap-1 text-[11px] text-muted">
        <div className="flex gap-1">
          <dt className="font-medium">E-mail :</dt>
          <dd>{recipientEmail ?? text("shipments-[id]/non-renseigne-dans-la-fiche-client")}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="font-medium">{text("shipments-[id]/telephone")}</dt>
          <dd>{recipientPhone}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="font-medium">{text("shipments-[id]/proprietaire")}</dt>
          <dd>{ownerEmail ?? text("shipments-[id]/non-renseigne-au-depot")}</dd>
        </div>
        {notifyEmail && (
          <div className="flex gap-1">
            <dt className="font-medium">{text("shipments-[id]/message-automatique-envoye-vers")}</dt>
            <dd className="min-w-0 break-all">{notifyEmail}</dd>
          </div>
        )}
      </dl>

      {message && (
        <p className="mt-3 rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
          {message}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null || !recipientEmail}
          onClick={() => resend("email")}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:border-brand disabled:opacity-50"
        >
          {busy === "email" ? "Envoi…" : "Renvoyer par e-mail"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => resend("sms")}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:border-brand disabled:opacity-50"
        >
          {busy === "sms" ? "Envoi…" : "Envoyer un SMS"}
        </button>
      </div>

      {!recipientEmail && (
        <p className="mt-2 text-[11px] leading-relaxed text-amber-300">
          {text("shipments/[id]/renseignez-le-mail-du-client-dans-sa-fiche-pou")} par
          e-mail.
        </p>
      )}

      {failed && (() => {
        const help = explainMailFailure({
          error: failed.error,
          to: failed.recipient,
        });
        return (
          <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/15 p-3 text-[11px] leading-relaxed text-rose-300">
            <p className="font-semibold">{help.title}</p>
            <p className="mt-1">{help.detail}</p>
            <p className="mt-1.5">
              <span className="font-semibold">{text("shipments/[id]/pour-corriger")}</span> {help.action}
            </p>
            <details className="mt-1.5">
              <summary className="cursor-pointer text-rose-300/80">
                {text("shipments-[id]/reponse-brute-du-fournisseur")}
              </summary>
              <code className="mt-1 block whitespace-pre-wrap break-words text-[10px] text-rose-200/70">
                {failed.error ?? text("shipments-[id]/aucune-reponse")}
              </code>
            </details>
          </div>
        );
      })()}

      {history.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line pt-2 text-[11px]">
          {history.slice(0, 5).map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 py-1.5">
              <span className="font-medium uppercase tracking-wide text-muted">
                {entry.channel === "email" ? "E-mail" : "SMS"}
              </span>
              <span className="min-w-0 flex-1 truncate">{entry.recipient}</span>
              <span
                title={entry.error ?? undefined}
                className={
                  entry.status === "sent"
                    ? "text-emerald-300"
                    : entry.status === "skipped"
                      ? "text-amber-300"
                      : "text-rose-300"
                }
              >
                {entry.status === "sent"
                  ? text("shipments-[id]/envoye")
                  : entry.status === "skipped"
                    ? text("shipments-[id]/simule")
                    : mailFailureReason(null, entry.error) ===
                        "sandbox_recipient"
                      ? text("shipments-[id]/non-delivre")
                      : text("shipments-[id]/echec")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Date lisible, tolérante aux valeurs manquantes ou mal converties. */
function humanDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "date inconnue"
    : date.toLocaleString("fr-FR");
}
