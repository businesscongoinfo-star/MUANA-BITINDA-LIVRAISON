"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  WHATSAPP_STATUS_LABELS,
  formatDate,
  previewWhatsapp,
  retryWhatsapp,
  sendWhatsapp,
  type WhatsappMessage,
  type WhatsappPreview,
  type WhatsappShipmentChannels,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/**
 * Notifications WhatsApp d'un dossier (vague 5).
 *
 * Le geste demandé est un seul bouton : « 🟢 Envoyer une notification
 * WhatsApp ». Il ouvre un **aperçu** déjà rempli à partir du dossier — nom,
 * numéro, numéro de suivi, statut, trajet, bureau — que l'agent peut relire ou
 * corriger, puis confirmer. Rien n'est ressaisi : les champs viennent du colis.
 *
 * Trois principes visibles à l'écran, parce qu'ils sont la règle du serveur :
 *  - un message n'est « envoyé » que si le fournisseur l'a accepté ;
 *  - « distribué » et « lu » n'arrivent que par l'accusé de Meta (webhook) ;
 *  - un refus (numéro invalide, STOP, hors fenêtre de 24 h) est expliqué, pas
 *    maquillé en succès.
 */

const STATUS_STYLES: Record<string, string> = {
  ACCEPTED: "bg-sky-50 text-sky-700",
  DELIVERED: "bg-emerald-500/15 text-emerald-300",
  READ: "bg-emerald-500/20 text-emerald-300",
  FAILED: "bg-red-50 text-red-700",
  RETRY: "bg-amber-500/15 text-amber-300",
  SKIPPED: "bg-surface-2 text-muted",
  PENDING: "bg-surface-2 text-muted",
  SENDING: "bg-sky-50 text-sky-700",
};

/** Les 22 étapes proposées à l'agent pour un envoi manuel. */
const EVENT_CHOICES: { value: string; label: string }[] = [
  { value: "", label: "Message libre (sans étape)" },
  { value: "RECEIVED_AT_WAREHOUSE", label: "Colis reçu à l’entrepôt" },
  { value: "WEIGHED", label: "Pesée enregistrée" },
  { value: "PREPARING", label: "Préparation du colis" },
  { value: "AWAITING_GROUPAGE", label: "Attente de groupage" },
  { value: "GROUPAGE_COMPLETED", label: "Groupage terminé" },
  { value: "SHIPMENT_CONFIRMED", label: "Expédition confirmée" },
  { value: "DEPARTED", label: "Départ de l’entrepôt" },
  { value: "VESSEL_DEPARTED", label: "Départ navire / avion" },
  { value: "IN_TRANSIT", label: "En transit" },
  { value: "ARRIVED_IN_COUNTRY", label: "Arrivée dans le pays" },
  { value: "CUSTOMS_PENDING", label: "En cours de dédouanement" },
  { value: "RECEIVED_AT_OFFICE", label: "Réception au bureau" },
  { value: "READY_FOR_PICKUP", label: "Disponible au retrait" },
  { value: "COURIER_ASSIGNED", label: "Affecté à un livreur" },
  { value: "OUT_FOR_DELIVERY", label: "En cours de livraison" },
  { value: "DELIVERED", label: "Colis livré" },
  { value: "DELIVERY_FAILED", label: "Échec de livraison" },
  { value: "RETURNED", label: "Colis retourné" },
  { value: "PAYMENT_RECEIVED", label: "Paiement reçu" },
  { value: "PAYMENT_DUE", label: "Solde à régler" },
  { value: "INCIDENT", label: "Incident / retard" },
];

const channelLabel = (status: string | null) => {
  if (!status) return "Aucun envoi";
  const map: Record<string, string> = {
    sent: "Envoyé",
    delivered: "Distribué",
    skipped: "Non envoyé",
    failed: "Échec",
    pending: "En attente",
    retry: "Nouvelle tentative",
  };
  return map[status.toLowerCase()] ?? status;
};

const channelTone = (status: string | null) => {
  if (!status) return "text-muted";
  const value = status.toLowerCase();
  if (value === "sent" || value === "delivered" || value === "read")
    return "text-emerald-300";
  if (value === "failed") return "text-red-700";
  if (value === "skipped") return "text-muted";
  return "text-amber-300";
};

export function WhatsappPanel({
  shipmentId,
  messages,
  channels,
  recipientPhone,
  canSend,
}: {
  shipmentId: string;
  messages: WhatsappMessage[];
  channels: WhatsappShipmentChannels;
  recipientPhone: string;
  /** Permission `shipments.status` : décide de l'affichage du bouton d'envoi. */
  canSend: boolean;
}) {
  const text = useAdminText();
  const router = useRouter();
  const [preview, setPreview] = useState<WhatsappPreview | null>(null);
  const [body, setBody] = useState("");
  const [event, setEvent] = useState("");
  const [opening, setOpening] = useState(false);
  const [sending, setSending] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function token(): Promise<string | null> {
    const value = await currentIdToken();
    if (!value) setError(text("shipments-[id]/session-expiree-reconnectez-vous"));
    return value;
  }

  /** Prépare l'aperçu — aucun envoi à ce stade. */
  async function open(step = event) {
    setOpening(true);
    setError(null);
    setNotice(null);
    try {
      const value = await token();
      if (!value) return;
      const result = await previewWhatsapp(
        { shipmentId, event: step || undefined },
        { token: value },
      );
      setPreview(result);
      setBody(result.body);
      setEvent(step);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : text("shipments-[id]/impossible-de-preparer-le-message-api-injoigna"),
      );
    } finally {
      setOpening(false);
    }
  }

  async function confirm() {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const value = await token();
      if (!value) return;
      const result = await sendWhatsapp(
        { shipmentId, body, event: event || undefined, confirmed: true },
        { token: value },
      );
      const message = result.message;

      if (message.status === "ACCEPTED" || message.status === "DELIVERED") {
        setNotice(
          result.duplicate
            ? text("shipments-[id]/ce-message-avait-deja-ete-envoye-aucun-doublon")
            : text("shipments-[id]/message-accepte-par-whatsapp-la-distribution-s"),
        );
        setPreview(null);
      } else if (message.status === "SKIPPED") {
        setError(message.lastError ?? text("shipments-[id]/message-non-envoye"));
      } else if (message.status === "RETRY" || message.status === "FAILED") {
        setError(message.lastError ?? text("shipments-[id]/le-fournisseur-a-refuse-le-message"));
      } else {
        setNotice(
          `Message enregistré (${WHATSAPP_STATUS_LABELS[message.status]}).`,
        );
        setPreview(null);
      }
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Envoi impossible : API injoignable.",
      );
    } finally {
      setSending(false);
    }
  }

  async function retry(id: string) {
    setRetrying(id);
    setError(null);
    try {
      const value = await token();
      if (!value) return;
      const message = await retryWhatsapp(id, { token: value });
      if (message.status === "ACCEPTED") {
        setNotice(text("shipments-[id]/message-renvoye-et-accepte-par-whatsapp"));
      } else {
        setError(message.lastError ?? text("shipments-[id]/nouvel-echec-du-fournisseur"));
      }
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Relance impossible : API injoignable.",
      );
    } finally {
      setRetrying(null);
    }
  }

  const lastWhatsapp = messages[0] ?? null;

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Notifications WhatsApp</h2>
          <p className="mt-1 text-xs text-muted">
            Numéro du dossier :{" "}
            <span className="font-mono">{recipientPhone || "—"}</span>
            {lastWhatsapp && (
              <>
                {" · "}dernier message {formatDate(lastWhatsapp.createdAt)}
              </>
            )}
          </p>
        </div>

        {canSend && (
          <button
            type="button"
            onClick={() => void open("")}
            disabled={opening || sending}
            className="rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-[#083b21] shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {opening ? text("shipments-[id]/preparation") : "🟢 Envoyer une notification WhatsApp"}
          </button>
        )}
      </div>

      {/* Trois canaux visibles d'un coup d'œil (point 9). */}
      <dl className="mt-4 grid gap-2 sm:grid-cols-3">
        {(
          [
            ["whatsapp", "WhatsApp", channels.whatsapp],
            ["sms", "SMS", channels.sms],
            ["email", "E-mail", channels.email],
          ] as const
        ).map(([key, label, state]) => (
          <div key={key} className="rounded-lg border border-line px-3 py-2">
            <dt className="text-[10px] uppercase tracking-wide text-muted">
              {label}
            </dt>
            <dd className={`text-sm font-medium ${channelTone(state.status)}`}>
              {channelLabel(state.status)}
            </dd>
            {state.lastAt && (
              <dd className="text-[10px] text-muted">
                {formatDate(state.lastAt)}
              </dd>
            )}
          </div>
        ))}
      </dl>

      {notice && (
        <p className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {/* Aperçu avant confirmation : rien n'est parti. */}
      {preview && (
        <div className="mt-4 rounded-xl border border-[#25D366]/40 bg-[#25D366]/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#0b5f36]">
              {text("shipments-[id]/apercu-aucun-envoi-effectue")}
            </p>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="text-xs text-muted hover:text-ink"
            >
              Annuler
            </button>
          </div>

          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <p>
              <span className="text-muted">Destinataire : </span>
              <span className="font-medium">{preview.recipientName}</span>
            </p>
            <p>
              <span className="text-muted">{text("shipments-[id]/numero")} </span>
              <span className="font-mono">{preview.recipient ?? "absent"}</span>
            </p>
          </div>

          {!preview.valid && (
            <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-300">
              {text("shipments-[id]/le-dossier-ne-contient-pas-de-numero-whatsapp")}
            </p>
          )}
          {!preview.consent && (
            <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-300">
              Le client a refusé les notifications WhatsApp (ou s’est désinscrit
              par « STOP »). L’envoi sera bloqué.
            </p>
          )}
          {preview.requiresTemplate && (
            <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
              {text("shipments-[id]/fenetre-de-24-h-fermee-seul-un-modele-approuve")}
            </p>
          )}

          <label
            className="mt-3 block text-xs font-medium"
            htmlFor="whatsapp-event"
          >
            {text("shipments-[id]/etape-annoncee")}
          </label>
          <select
            id="whatsapp-event"
            value={event}
            onChange={(change) => {
              setEvent(change.target.value);
              void open(change.target.value);
            }}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm"
          >
            {EVENT_CHOICES.map((choice) => (
              <option key={choice.value || "free"} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>

          <label
            className="mt-3 block text-xs font-medium"
            htmlFor="whatsapp-body"
          >
            Message ({body.length}/{preview.maxLength})
          </label>
          <textarea
            id="whatsapp-body"
            value={body}
            onChange={(change) => setBody(change.target.value)}
            rows={7}
            maxLength={preview.maxLength}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 font-mono text-xs leading-relaxed"
          />

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={sending || !body.trim()}
              className="rounded-xl bg-[#128C7E] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {sending ? "Envoi…" : "Confirmer l’envoi"}
            </button>
            <button
              type="button"
              onClick={() => void open(event)}
              disabled={opening}
              className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:border-brand"
            >
              {text("shipments-[id]/retablir-le-texte-propose")}
            </button>
          </div>
        </div>
      )}

      {/* Historique WhatsApp du dossier. */}
      <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">
        Historique WhatsApp ({messages.length})
      </h3>
      {messages.length === 0 && (
        <p className="mt-2 rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
          {text("shipments/[id]/aucun-message-whatsapp-pour-ce-dossier")} ce dossier.
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {messages.map((message) => (
          <li key={message.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  STATUS_STYLES[message.status] ?? "bg-surface-2 text-muted"
                }`}
              >
                {WHATSAPP_STATUS_LABELS[message.status]}
              </span>
              <span className="font-medium">{message.event}</span>
              <span className="text-muted">
                {message.mode === "MANUAL" ? "manuel" : "automatique"} ·{" "}
                {formatDate(message.createdAt)}
              </span>
              {message.createdByName && (
                <span className="text-muted">par {message.createdByName}</span>
              )}
              {message.agencyName && (
                <span className="text-muted">· {message.agencyName}</span>
              )}
              {(message.status === "FAILED" || message.status === "RETRY") &&
                canSend && (
                  <button
                    type="button"
                    onClick={() => void retry(message.id)}
                    disabled={retrying === message.id}
                    className="ml-auto rounded-lg border border-line px-2 py-1 text-[11px] font-medium hover:border-brand disabled:opacity-50"
                  >
                    {retrying === message.id ? "Relance…" : text("shipments-[id]/reessayer-lenvoi")}
                  </button>
                )}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-ink/80">
              {message.body}
            </p>
            {message.lastError && (
              <p className="mt-1 text-[11px] text-red-600">
                {message.lastError}
              </p>
            )}
            {message.deliveredAt && message.status !== "DELIVERED" && (
              <p className="mt-1 text-[11px] text-muted">
                Distribué le {formatDate(message.deliveredAt)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
