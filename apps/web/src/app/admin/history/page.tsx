import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { getAuditLog, type AuditEntry } from "@/lib/api";
import { currentDictionary } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { dateLocale, type Locale } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/**
 * Historique des modifications.
 *
 * L'admin (et le responsable) retrouve ici qui a corrigé une expédition, changé
 * un statut ou modifié une fiche client : la réponse à « ce prix a bougé, qui
 * l'a changé ? » sans fouiller la base.
 */
export default async function AdminHistory({
  searchParams,
}: {
  searchParams: Promise<{ search?: string | string[] }>;
}) {
  const locale = await currentLocale();
  const text = adminText(locale);
  const params = await searchParams;
  const search = first(params.search) ?? "";
  const { t } = await currentDictionary();

  const session = await readSession();

  let log: { entries: AuditEntry[]; total: number; demo: boolean } | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    log = await getAuditLog({ search, limit: 200 }, session);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Historique
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("history/qui-a-modifie-quoi-corrections-dexpeditions-ch")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PrintLink href="/admin/rapport/historique" params={{ search }}>
            {text("impression/imprimer")}
          </PrintLink>
        <Link
          href="/admin/shipments"
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-center text-sm font-semibold"
        >
          {text("history/expeditions")}
        </Link>
        </div>
      </div>

      <form
        action="/admin/history"
        className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          name="search"
          defaultValue={search}
          placeholder={text("history/numero-de-suivi-membre-champ-modifie")}
          className="h-11 min-h-11 flex-1 rounded-xl border border-line bg-surface px-4 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        <button
          type="submit"
          className="h-11 rounded-xl bg-brand px-5 text-sm font-semibold hover:bg-brand-dark"
        >
          Rechercher
        </button>
        {search && (
          <Link
            href="/admin/history"
            className="grid h-11 place-items-center rounded-xl border border-line bg-surface px-4 text-sm"
          >
            {text("history/reinitialiser")}
          </Link>
        )}
      </form>

      {problem && <ApiErrorPanel problem={problem} />}

      {log && log.demo && (
        <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/15 p-4 text-sm text-amber-200">
          {text("history/mode-demonstration-les-entrees-ci-dessous-sont")}
        </div>
      )}

      {log && !log.demo && log.entries.length === 0 && (
        <div className="mt-5 rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
          {search
            ? text("history/aucune-modification-ne-correspond-a-cette-rech")
            : text("history/aucune-modification-enregistree-pour-le-moment")}
        </div>
      )}

      {log && log.entries.length > 0 && (
        <>
          <p className="mt-5 text-xs text-muted">
            {log.total} entrée{log.total > 1 ? "s" : ""}
            {log.entries.length < log.total
              ? ` · ${log.entries.length} plus récentes affichées`
              : ""}
          </p>

          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Quand</th>
                  <th className="px-3 py-2.5 font-medium">Action</th>
                  <th className="px-3 py-2.5 font-medium">Cible</th>
                  <th className="hidden px-3 py-2.5 font-medium sm:table-cell">
                    Champs
                  </th>
                  <th className="px-3 py-2.5 font-medium">Auteur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {log.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                      {whenLabel(entry.createdAt, text, locale)}
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand-dark">
                        {t.statuses.audit[
                          entry.action as keyof typeof t.statuses.audit
                        ] ?? entry.action}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs">
                      {entry.target ?? "—"}
                      {entry.detail && (
                        <span className="mt-0.5 block font-sans text-[13px] text-muted">
                          {entry.detail}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-3 text-xs text-muted sm:table-cell">
                      {entry.fields.length > 0 ? entry.fields.join(", ") : "—"}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {entry.actorName ?? "—"}
                      {entry.actorRole && (
                        <span className="ml-1 text-muted">
                          ({t.admin.roles[
                            entry.actorRole as keyof typeof t.admin.roles
                          ] ?? entry.actorRole})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

/** Date lisible et relative, tolérante aux valeurs manquantes. */
function whenLabel(
  value: string | null,
  text: AdminTranslator,
  locale: Locale,
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "date inconnue";

  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return text("history/a-linstant");
  if (minutes < 60) return `${minutes} ${text("history/min")}`;
  if (minutes < 24 * 60)
    return `${Math.round(minutes / 60)} ${text("history/heure")}`;
  if (minutes < 7 * 24 * 60)
    return `${Math.round(minutes / 1440)} ${text("history/jour")}`;
  return date.toLocaleDateString(dateLocale(locale), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
