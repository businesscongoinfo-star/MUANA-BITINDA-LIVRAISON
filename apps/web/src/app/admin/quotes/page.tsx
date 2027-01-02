import { PrintLink } from "@/components/print-link";
import {
  formatDate,
  formatMoney,
  listQuotes,
  type QuoteRecord,
  type QuoteStatus,
  type Currency,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { QuoteDecisionForm } from "./decision-form";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

const STATUS_KEYS: Record<string, string> = {
  NEW: "quotes/statut-nouvelle",
  IN_PROGRESS: "quotes/statut-en-cours",
  QUOTED: "quotes/statut-devis-envoye",
  WON: "quotes/statut-gagnee",
  LOST: "quotes/statut-perdue",
  CANCELLED: "quotes/statut-annulee",
};

const MODE_KEYS: Record<string, string> = {
  AIR: "tarifs/aerien",
  SEA: "shipments-new/maritime",
  ROAD: "shipments-new/routier",
  RAIL: "shipments-new/ferroviaire",
  GROUPAGE: "tarifs/groupage",
  CONTAINER: "tarifs/conteneur-complet",
  LOCAL: "tarifs/livraison-locale",
  A_CONFIRMER: "tarifs/a-confirmer",
};

export const instant = false;
export async function generateMetadata() {
  const text = adminText(await currentLocale());
  return { title: text("quotes/titre") };
}

const STATUS_STYLES: Record<QuoteStatus, string> = {
  NEW: "bg-amber-500/15 text-amber-300 ring-amber-200",
  IN_PROGRESS: "bg-blue-500/15 text-blue-300 ring-blue-200",
  QUOTED: "bg-violet-50 text-violet-700 ring-violet-200",
  WON: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  LOST: "bg-rose-500/15 text-rose-300 ring-rose-200",
  CANCELLED: "bg-surface-2 text-muted ring-slate-200",
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Demandes de devis déposées depuis la vitrine.
 *
 * Ce sont de vraies demandes clients : nom, téléphone, trajet, marchandise.
 * L'écran sert à les traiter (statut, montant proposé, responsable, note
 * interne) et n'affiche que ce que l'API veut bien rendre — il ne devine rien.
 *
 * La « note interne » n'est jamais renvoyée au client : elle vit dans le
 * document `quotes` et n'est lue que par les routes authentifiées.
 */
export default async function AdminQuotes({
  searchParams,
}: PageProps<"/admin/quotes">) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";

  const session = await readSession();

  let quotes: QuoteRecord[] | null = null;
  let counts: Record<string, number> = {};
  let total = 0;
  let problem: AdminApiProblem | null = null;

  try {
    const result = await listQuotes(session);
    quotes = Array.isArray(result.data) ? result.data : [];
    counts = result.counts ?? {};
    total = result.total ?? quotes.length;
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!quotes) {
    return (
      <>
        <h1 className="text-lg font-semibold">{text("quotes/titre")}</h1>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const filtered = status ? quotes.filter((quote) => quote.status === status) : quotes;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{text("quotes/titre")}</h1>
          <p className="mt-1 text-xs text-muted">
            {total} demande{total > 1 ? "s" : ""} reçue{total > 1 ? "s" : ""} depuis
            le site. Chaque demande a reçu une référence DEV-… et une
            confirmation par e-mail au client.
          </p>
        </div>
        <PrintLink href="/admin/rapport/devis" params={{ status }}>
          {text("impression/imprimer")}
        </PrintLink>
        <div className="flex flex-wrap gap-1.5 text-[13px]">
          <a
            href="/admin/quotes"
            className={`rounded-lg px-2.5 py-1.5 ring-1 ${
              status === "" ? "bg-brand ring-brand" : "bg-surface text-muted ring-line hover:ring-brand/40"
            }`}
          >
            Toutes ({total})
          </a>
          {(Object.keys(STATUS_KEYS) as QuoteStatus[]).map((item) => (
            <a
              key={item}
              href={`/admin/quotes?status=${item}`}
              className={`rounded-lg px-2.5 py-1.5 ring-1 ${
                status === item
                  ? "bg-brand ring-brand"
                  : "bg-surface text-muted ring-line hover:ring-brand/40"
              }`}
            >
              {text(STATUS_KEYS[item])} ({counts[item] ?? 0})
            </a>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
          <p className="font-medium text-foreground">
            {status ? "Aucune demande dans ce statut." : "Aucune demande pour l'instant."}
          </p>
          <p className="mt-1.5 text-xs">
            Les demandes déposées depuis le formulaire de la page d&apos;accueil
            apparaissent ici immédiatement. Un client peut aussi vous appeler
            directement : dans ce cas, créez l&apos;expédition depuis
            « Expéditions ».
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {filtered.map((quote) => (
            <article
              key={quote.id}
              className="rounded-2xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold tracking-wide">
                      {quote.reference}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_STYLES[quote.status]}`}
                    >
                      {text(STATUS_KEYS[quote.status])}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold">{quote.fullName}</p>
                  <p className="text-[13px] text-muted">
                    {quote.phone} · {quote.email}
                  </p>
                </div>
                <div className="text-right text-[13px] text-muted">
                  <p>{formatDate(quote.createdAt)}</p>
                  {quote.quotedAmount != null && (
                    <p className="mt-0.5 font-semibold text-brand-dark">
                      {formatMoney(quote.quotedAmount, (quote.currency as Currency | null) ?? "XAF")}
                    </p>
                  )}
                </div>
              </div>

              <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-muted">{text("quotes/trajet")}</dt>
                  <dd className="font-medium">
                    {quote.originCity} → {quote.destinationCity}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{text("quotes/marchandise")}</dt>
                  <dd className="font-medium">{quote.goodsType}</dd>
                </div>
                <div>
                  <dt className="text-muted">{text("quotes/mode-demande")}</dt>
                  <dd className="font-medium">
                    {MODE_KEYS[quote.mode] ? text(MODE_KEYS[quote.mode]) : quote.mode}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{text("quotes/quantites")}</dt>
                  <dd className="font-medium">
                    {[
                      quote.packages != null ? `${quote.packages} colis` : null,
                      quote.weightKg != null ? `${quote.weightKg} kg` : null,
                      quote.volumeM3 != null ? `${quote.volumeM3} m³` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || text("quotes/non-precisees")}
                  </dd>
                </div>
                {quote.description && (
                  <div className="sm:col-span-2 lg:col-span-4">
                    <dt className="text-muted">{text("quotes/description-du-client")}</dt>
                    <dd className="whitespace-pre-line">{quote.description}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-muted">{text("quotes/responsable")}</dt>
                  <dd className="font-medium">
                    {quote.assignedTo || text("quotes/non-assignee")}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{text("quotes/contact-client")}</dt>
                  <dd>
                    <a
                      href={`tel:${quote.phone.replace(/[^\d+]/g, "")}`}
                      className="font-medium text-brand hover:underline"
                    >{text("quotes/appeler")}</a>
                    {" · "}
                    <a
                      href={`mailto:${quote.email}?subject=${encodeURIComponent(
                        `Votre demande de devis ${quote.reference}`,
                      )}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {text("quotes/ecrire")}
                    </a>
                  </dd>
                </div>
              </dl>

              <QuoteDecisionForm quote={quote} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
