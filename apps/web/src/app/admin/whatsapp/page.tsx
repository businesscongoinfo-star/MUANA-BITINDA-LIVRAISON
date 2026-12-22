import Link from "next/link";
import {
  ApiError,
  formatDate,
  WHATSAPP_STATUS_LABELS,
  getWhatsappSettings,
  getWhatsappStats,
  listAgencies,
  listWhatsappMessages,
  type WhatsappMessage,
  type WhatsappStats,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { WhatsappSettingsForm } from "./settings-form";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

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

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * Paramètres WhatsApp et centre de notifications du canal (point 8).
 *
 * Trois choses à l'écran, dans cet ordre :
 *  1. le canal est-il branché, et qui peut envoyer quoi ;
 *  2. ce qui est réellement parti, avec les accusés de Meta ;
 *  3. les échecs, avec le bouton de relance — un message n'est jamais
 *     « distribué » parce que l'API l'a accepté.
 */
export default async function WhatsappAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";

  const session = await readSession();

  let settings: Awaited<ReturnType<typeof getWhatsappSettings>> | null = null;
  let stats: WhatsappStats | null = null;
  let messages: WhatsappMessage[] = [];
  let total = 0;
  let agencies: { id: string; name: string; country: string }[] = [];
  let error: string | null = null;

  try {
    settings = await getWhatsappSettings(session);
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  if (settings?.canManage) {
    [stats, agencies] = await Promise.all([
      getWhatsappStats({ days: 30 }, session).catch(() => null),
      listAgencies({ pageSize: 100 }, session)
        .then((page) =>
          page.data.map((row) => ({
            id: row.id,
            name: row.name,
            country: row.country,
          })),
        )
        .catch(() => []),
    ]);
  }

  try {
    const result = await listWhatsappMessages(
      { status: status || undefined, pageSize: 25 },
      session,
    );
    messages = result.data;
    total = result.meta.total;
  } catch {
    // Le centre de notifications peut être vide sans que l'écran échoue.
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          WhatsApp
        </h1>
        <p className="mt-1 text-sm text-muted">
          Canal officiel WhatsApp Business (Meta Cloud API) : réglages,
          événements déclencheurs et supervision de tous les envois.
        </p>
      </header>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {settings && (
        <WhatsappSettingsForm
          settings={settings}
          stats={stats}
          agencies={agencies}
        />
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Centre de notifications ({total})
          </h2>
          <Link
            href="/admin/notifications"
            className="text-xs text-brand hover:underline"
          >
            {text("whatsapp/voir-aussi-la-file-e-mail-sms")}-mail / SMS ↗
          </Link>
        </div>

        <nav className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {[
            { value: "", label: "Tous" },
            ...Object.entries(WHATSAPP_STATUS_LABELS).map(([value, label]) => ({
              value,
              label,
            })),
          ].map((item) => (
            <Link
              key={item.value || "all"}
              href={{
                pathname: "/admin/whatsapp",
                query: item.value ? { status: item.value } : {},
              }}
              className={`rounded-lg border px-2.5 py-1.5 ${
                item.value === status
                  ? "border-brand bg-brand/10 font-semibold text-brand-dark"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {messages.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted">
            {text("whatsapp/aucun-message-pour-ce-filtre")}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-black/[0.02] text-[10px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">{text("finance/th-colis")}</th>
                  <th className="px-3 py-2">{text("whatsapp/etape")}</th>
                  <th className="px-3 py-2">{text("fournisseur/client")}</th>
                  <th className="px-3 py-2">{text("whatsapp/numero")}</th>
                  <th className="px-3 py-2">Bureau</th>
                  <th className="px-3 py-2">{text("whatsapp/employe")}</th>
                  <th className="px-3 py-2">{text("boutique/statut")}</th>
                  <th className="px-3 py-2">{text("finance/th-date")}</th>
                </tr>
              </thead>
              <tbody>
                {messages.map((message) => (
                  <tr
                    key={message.id}
                    className="border-t border-line align-top"
                  >
                    <td className="px-3 py-2 font-mono">
                      <Link
                        href={`/admin/shipments/${message.shipmentId}`}
                        className="text-brand-dark hover:underline"
                      >
                        {message.trackingNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {message.event}
                      <span className="block text-[10px] text-muted">
                        {message.mode === "MANUAL" ? "manuel" : "automatique"}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {message.recipientName ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {message.recipient ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {message.agencyName ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {message.createdByName ?? text("whatsapp/systeme")}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          STATUS_STYLES[message.status] ??
                          "bg-surface-2 text-muted"
                        }`}
                      >
                        {WHATSAPP_STATUS_LABELS[message.status]}
                      </span>
                      {message.lastError && (
                        <p className="mt-1 max-w-[16rem] text-[10px] text-red-600">
                          {message.lastError}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {formatDate(message.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
