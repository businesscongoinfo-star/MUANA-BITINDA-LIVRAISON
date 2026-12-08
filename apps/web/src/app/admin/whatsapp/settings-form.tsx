"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  WHATSAPP_STATUS_LABELS,
  formatDate,
  retryWhatsapp,
  updateWhatsappSettings,
  type WhatsappSettings,
  type WhatsappStats,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/**
 * Paramètres WhatsApp (Super Administrateur).
 *
 * Deux zones, volontairement séparées :
 *  - **ce que l'on règle ici** : ouvrir ou fermer le canal, autoriser les
 *    envois automatiques et manuels, choisir le modèle approuvé, restreindre
 *    des agences ;
 *  - **ce qui n'est jamais ici** : le jeton d'accès et le secret d'application.
 *    L'écran se contente d'afficher « configuré / non configuré » — un jeton
 *    saisi dans un formulaire finirait dans une sauvegarde ou une capture.
 */

const EVENTS: { value: string; label: string }[] = [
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
  { value: "CUSTOMS_PENDING", label: "Dédouanement" },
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

export function WhatsappSettingsForm({
  settings,
  stats,
  agencies,
}: {
  settings: WhatsappSettings;
  stats: WhatsappStats | null;
  agencies: { id: string; name: string; country: string }[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [enabled, setEnabled] = useState(settings.enabled);
  const [automaticEnabled, setAutomaticEnabled] = useState(
    settings.automaticEnabled,
  );
  const [manualEnabled, setManualEnabled] = useState(settings.manualEnabled);
  const [templateName, setTemplateName] = useState(settings.templateName ?? "");
  const [language, setLanguage] = useState(settings.language || "fr");
  const [phoneNumberId, setPhoneNumberId] = useState(
    settings.phoneNumberId ?? "",
  );
  const [businessAccountId, setBusinessAccountId] = useState(
    settings.businessAccountId ?? "",
  );
  const [displayName, setDisplayName] = useState(settings.displayName ?? "");
  const [allowedEvents, setAllowedEvents] = useState<string[]>(
    settings.allowedEvents,
  );
  const [allowedAgencyIds, setAllowedAgencyIds] = useState<string[]>(
    settings.allowedAgencyIds,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);

  const canManage = settings.canManage ?? false;

  const toggle = (list: string[], value: string) =>
    list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];

  async function save() {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const token = await currentIdToken();
      if (!token) {
        setError("Session expirée : reconnectez-vous.");
        return;
      }
      const updated = await updateWhatsappSettings(
        {
          enabled,
          automaticEnabled,
          manualEnabled,
          templateName: templateName.trim() || undefined,
          language: language.trim() || "fr",
          phoneNumberId: phoneNumberId.trim() || undefined,
          businessAccountId: businessAccountId.trim() || undefined,
          displayName: displayName.trim() || undefined,
          allowedEvents,
          allowedAgencyIds,
        },
        { token },
      );
      setNotice(
        updated.enabled
          ? "Réglages enregistrés. Le canal WhatsApp est ouvert."
          : "Réglages enregistrés. Le canal WhatsApp est fermé.",
      );
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Enregistrement impossible : API injoignable.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function retry(id: string) {
    setRetrying(id);
    setError(null);
    try {
      const token = await currentIdToken();
      if (!token) return;
      const message = await retryWhatsapp(id, { token });
      if (message.status !== "ACCEPTED") {
        setError(message.lastError ?? "Nouvel échec du fournisseur.");
      } else {
        setNotice("Message renvoyé et accepté par WhatsApp.");
      }
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : "Relance impossible.",
      );
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* État du transport : jamais le secret lui-même. */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Compte WhatsApp Business</h2>
        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
          <p>
            <span className="text-muted">Transport : </span>
            <span
              className={
                settings.transport.configured
                  ? "font-medium text-emerald-700"
                  : "font-medium text-red-700"
              }
            >
              {settings.transport.configured
                ? "configuré (Meta Cloud API)"
                : "non configuré"}
            </span>
          </p>
          <p>
            <span className="text-muted">Jeton d’accès : </span>
            <span className="font-medium">
              {settings.secrets?.tokenConfigured
                ? "présent côté serveur"
                : "absent"}
            </span>
          </p>
          <p>
            <span className="text-muted">Secret d’application : </span>
            <span className="font-medium">
              {settings.secrets?.appSecretConfigured ? "présent" : "absent"}
            </span>
          </p>
          <p>
            <span className="text-muted">Jeton de vérification webhook : </span>
            <span className="font-medium">
              {settings.secrets?.verifyTokenConfigured ? "présent" : "absent"}
            </span>
          </p>
        </div>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-700">
          Le jeton et le secret ne sont <strong>jamais</strong> affichés ni
          modifiables depuis cet écran : ils vivent dans les variables
          d’environnement du serveur. Configurés ici : identifiant du numéro
          expéditeur, compte Business, modèle approuvé.
        </p>
      </section>

      {/* Interrupteurs. */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Autorisations</h2>
        <div className="mt-3 space-y-3">
          {[
            {
              key: "enabled" as const,
              value: enabled,
              set: setEnabled,
              label: "Activer le canal WhatsApp",
              hint: "Fermé : aucun message ne part, ni automatique ni manuel.",
            },
            {
              key: "automatic" as const,
              value: automaticEnabled,
              set: setAutomaticEnabled,
              label: "Messages automatiques à chaque étape",
              hint: "Un message par événement et par colis, sans doublon.",
            },
            {
              key: "manual" as const,
              value: manualEnabled,
              set: setManualEnabled,
              label: "Autoriser l’envoi manuel depuis les dossiers",
              hint: "Bouton « Envoyer une notification WhatsApp » dans chaque dossier.",
            },
          ].map((row) => (
            <label key={row.key} className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={row.value}
                disabled={!canManage}
                onChange={(change) => row.set(change.target.checked)}
                className="mt-0.5 size-4 accent-[#25D366]"
              />
              <span>
                <span className="block text-sm font-medium">{row.label}</span>
                <span className="block text-xs text-muted">{row.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Modèle et compte. */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Modèle approuvé et compte</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            {
              id: "whatsapp-template",
              label: "Nom du modèle approuvé",
              value: templateName,
              set: setTemplateName,
              placeholder: "mb_notification",
            },
            {
              id: "whatsapp-language",
              label: "Langue du modèle",
              value: language,
              set: setLanguage,
              placeholder: "fr",
            },
            {
              id: "whatsapp-phone-id",
              label: "Identifiant du numéro expéditeur",
              value: phoneNumberId,
              set: setPhoneNumberId,
              placeholder: "123456789012345",
            },
            {
              id: "whatsapp-waba",
              label: "Compte WhatsApp Business (WABA)",
              value: businessAccountId,
              set: setBusinessAccountId,
              placeholder: "123456789012345",
            },
            {
              id: "whatsapp-display-name",
              label: "Nom affiché dans les messages",
              value: displayName,
              set: setDisplayName,
              placeholder: "NATAPHIL GLOBAL LOGISTICS",
            },
          ].map((field) => (
            <div key={field.id}>
              <label htmlFor={field.id} className="block text-xs font-medium">
                {field.label}
              </label>
              <input
                id={field.id}
                value={field.value}
                disabled={!canManage}
                placeholder={field.placeholder}
                onChange={(change) => field.set(change.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm disabled:opacity-60"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Événements déclencheurs. */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Événements déclencheurs</h2>
        <p className="mt-1 text-xs text-muted">
          Aucun coché = tous les événements adressables au client. Cochez pour
          restreindre.
        </p>
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {EVENTS.map((event) => (
            <label
              key={event.value}
              className="flex items-center gap-2 text-xs"
            >
              <input
                type="checkbox"
                checked={allowedEvents.includes(event.value)}
                disabled={!canManage}
                onChange={() =>
                  setAllowedEvents((current) => toggle(current, event.value))
                }
                className="size-3.5 accent-[#25D366]"
              />
              {event.label}
            </label>
          ))}
        </div>
      </section>

      {/* Agences autorisées. */}
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Agences autorisées</h2>
        <p className="mt-1 text-xs text-muted">
          Aucune cochée = tout le réseau. Utile pour démarrer pays par pays.
        </p>
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {agencies.map((agency) => (
            <label key={agency.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={allowedAgencyIds.includes(agency.id)}
                disabled={!canManage}
                onChange={() =>
                  setAllowedAgencyIds((current) => toggle(current, agency.id))
                }
                className="size-3.5 accent-[#25D366]"
              />
              {agency.name}
              <span className="text-muted">({agency.country})</span>
            </label>
          ))}
        </div>
      </section>

      {notice && (
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {canManage && (
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer les réglages"}
        </button>
      )}

      {/* Statistiques et échecs. */}
      {stats && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Statistiques</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {[
              ["Total", stats.total],
              ["Automatiques", stats.automatic],
              ["Manuels", stats.manual],
              ["Acceptés", stats.accepted],
              ["Distribués", stats.delivered],
              ["Lus", stats.read],
              ["Échecs", stats.failed],
              ["En attente", stats.pending + stats.retrying],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-lg border border-line px-3 py-2"
              >
                <dt className="text-[10px] uppercase tracking-wide text-muted">
                  {label}
                </dt>
                <dd className="text-base font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted">
            Taux de distribution (distribués + lus) :{" "}
            <strong>{Math.round(stats.deliveryRate * 100)} %</strong> — calculé
            sur les accusés réels de Meta, pas sur les acceptations.
          </p>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
            Échecs récents ({stats.recentFailures.length})
          </h3>
          {stats.recentFailures.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Aucun échec récent.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {stats.recentFailures.map((message) => (
                <li
                  key={message.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs"
                >
                  <span className="font-mono">{message.trackingNumber}</span>
                  <span className="text-muted">{message.event}</span>
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700">
                    {WHATSAPP_STATUS_LABELS[message.status]}
                  </span>
                  <span className="text-muted">
                    {formatDate(message.createdAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void retry(message.id)}
                    disabled={retrying === message.id}
                    className="ml-auto rounded-lg border border-line px-2 py-1 text-[11px] font-medium hover:border-brand disabled:opacity-50"
                  >
                    {retrying === message.id ? "Relance…" : "Réessayer"}
                  </button>
                  {message.lastError && (
                    <p className="w-full text-[11px] text-red-600">
                      {message.lastError}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
