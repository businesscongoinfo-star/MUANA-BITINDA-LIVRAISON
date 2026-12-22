import Link from "next/link";
import {
  ApiError,
  formatDate,
  listNotificationQueue,
  type QueueEntry,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { QueueControls, RetryButton } from "./queue-controls";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

const STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  SENDING: "En cours",
  SENT: "Envoyé",
  DELIVERED: "Distribué",
  FAILED: "Échec",
  RETRY: "Nouvelle tentative",
  SKIPPED: "Non envoyé",
};

const STATUS_STYLES: Record<string, string> = {
  SENT: "bg-emerald-500/15 text-emerald-300",
  DELIVERED: "bg-emerald-500/15 text-emerald-300",
  FAILED: "bg-red-50 text-red-700",
  RETRY: "bg-amber-500/15 text-amber-300",
  SKIPPED: "bg-surface-2 text-muted",
  PENDING: "bg-sky-50 text-sky-700",
  SENDING: "bg-sky-50 text-sky-700",
};

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * Supervision des envois client.
 *
 * La règle affichée est celle du serveur : un message n'est « envoyé » que si
 * le fournisseur l'a accepté. Un transport non configuré apparaît en « non
 * envoyé » avec sa raison — jamais en succès.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const page = Number.parseInt(first(params.page) ?? "1", 10) || 1;

  let result:
    | (Awaited<ReturnType<typeof listNotificationQueue>> & { counts: Record<string, number> })
    | null = null;
  let error: string | null = null;

  try {
    const session = await readSession();
    result = await listNotificationQueue(
      { status: status || undefined, page, pageSize: 25 },
      session,
    );
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  const entries: QueueEntry[] = result?.data ?? [];
  const counts = result?.counts ?? {};

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("notifications/envois-aux-clients-chemin")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          File d&apos;envoi des notifications : un message par événement et par
          canal, avec tentatives et motif d&apos;échec.
        </p>
      </header>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <QueueControls />

      <nav className="flex flex-wrap gap-1.5 text-xs">
        {[
          { value: "", label: "Tous" },
          ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
        ].map((item) => (
          <Link
            key={item.value || "all"}
            href={{
              pathname: "/admin/notifications",
              query: item.value ? { status: item.value } : {},
            }}
            className={`rounded-lg border px-2.5 py-1.5 ${
              item.value === status
                ? "border-brand bg-brand/10 font-semibold text-brand-dark"
                : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            {item.label}
            {item.value && (
              <span className="ml-1 rounded bg-black/[0.05] px-1 text-[10px]">
                {counts[item.value] ?? 0}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {entries.length === 0 && !error && (
        <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          {text("notifications/aucun-message-pour-ce-filtre-chemin")}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="min-w-full text-left text-xs">
          <thead className="bg-black/[0.02] text-[10px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">{text("finance/th-colis")}</th>
              <th className="px-3 py-2">{text("notifications/evenement")}</th>
              <th className="px-3 py-2">Canal</th>
              <th className="px-3 py-2">Destinataire</th>
              <th className="px-3 py-2">{text("boutique/statut")}</th>
              <th className="px-3 py-2">Tentatives</th>
              <th className="px-3 py-2">{text("notifications/cree")}</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="border-t border-line align-top">
                <td className="px-3 py-2 font-mono">
                  <Link
                    href={`/admin/shipments/${entry.shipmentId}`}
                    className="text-brand-dark hover:underline"
                  >
                    {entry.trackingNumber}
                  </Link>
                </td>
                <td className="px-3 py-2">{entry.event}</td>
                <td className="px-3 py-2 uppercase text-muted">{entry.channel}</td>
                <td className="px-3 py-2">
                  <span className="block">{entry.recipientName ?? "—"}</span>
                  <span className="text-muted">{entry.recipient ?? "—"}</span>
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      STATUS_STYLES[entry.status] ?? "bg-surface-2 text-muted"
                    }`}
                  >
                    {STATUS_LABELS[entry.status] ?? entry.status}
                  </span>
                  {entry.lastError && (
                    <p className="mt-1 max-w-[16rem] text-[10px] text-red-600">
                      {entry.lastError}
                    </p>
                  )}
                </td>
                <td className="px-3 py-2 text-muted">
                  {entry.attempts}/{entry.maxAttempts}
                  {entry.nextAttemptAt && (
                    <span className="block text-[10px]">
                      prochain : {formatDate(entry.nextAttemptAt)}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-muted">{formatDate(entry.createdAt)}</td>
                <td className="px-3 py-2">
                  {(entry.status === "FAILED" || entry.status === "RETRY") && (
                    <RetryButton id={entry.id} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
