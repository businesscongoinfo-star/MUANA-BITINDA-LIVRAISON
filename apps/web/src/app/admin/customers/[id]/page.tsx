import Link from "next/link";
import { getCountry } from "@mb/shared";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDate,
  formatMoney,
  getCustomer,
  listDeliveryRequests,
  listIncidents,
  listQuotes,
  listShipments,
  type DeliveryRequest,
  type Incident,
  type QuoteRecord,
  type Shipment,
} from "@/lib/api";
import {
  DOSSIER_TONES,
  belongsTo,
  buildDossier,
  type DossierEntry,
} from "@/lib/dossier-client";
import { currentLocale } from "@/lib/i18n/server";
import {
  IconClock,
  IconPackage,
  IconPerson,
  IconReceipt,
  IconTruck,
} from "@/components/icons";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";

import { CustomerEditForm } from "./edit-form";
import { CustomerDanger } from "./customer-danger";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";

export const instant = false;

export default async function CustomerDetail({
  params,
}: PageProps<"/admin/customers/[id]">) {
  const text = adminText(await currentLocale());
  const { id } = await params;
  const session = await readSession();

  let customer: Awaited<ReturnType<typeof getCustomer>> | null = null;
  let shipments: Awaited<ReturnType<typeof listShipments>> | null = null;
  let quotes: QuoteRecord[] = [];
  let requests: DeliveryRequest[] = [];
  let incidents: Incident[] = [];
  let problem: AdminApiProblem | null = null;

  try {
    customer = await getCustomer(id, session);
    if (customer) {
      /*
       * Un dossier se lit d'un seul tenant : expéditions, devis, demandes de
       * livraison et incidents sont chargés ensemble. Chaque source est
       * tolérante — un module en panne ne doit pas vider le dossier entier —
       * mais l'écran dit lesquelles n'ont pas répondu, plutôt que de laisser
       * croire à un client sans historique.
       */
      const [shipmentPage, quoteList, requestList, incidentPage] =
        await Promise.all([
          listShipments({ customerId: id, pageSize: 100 }, session).catch(
            () => null,
          ),
          listQuotes(session).catch(() => ({ data: [] as QuoteRecord[] })),
          listDeliveryRequests({}, session).catch(() => [] as DeliveryRequest[]),
          listIncidents({ pageSize: 200 }, session).catch(() => null),
        ]);
      shipments = shipmentPage;
      quotes = quoteList.data.filter((quote) => belongsTo(customer!, quote));
      requests = requestList.filter((request) => belongsTo(customer!, request));
      incidents = (incidentPage?.data ?? []).filter((incident) =>
        [incident.trackingNumber]
          .filter(Boolean)
          .some((tracking) =>
            [...(shipmentPage?.data ?? [])].some(
              (shipment) =>
                shipment.trackingNumber === tracking,
            ),
          ),
      );
    }
  } catch (cause) {
    // Une panne d'API n'est pas un client inexistant : afficher la cause
    // plutôt qu'une 404 trompeuse.
    problem = await describeApiProblem(cause);
  }

  if (!customer) {
    if (!problem) notFound();

    return (
      <>
        <Link
          href="/admin/customers"
          className="text-sm text-muted hover:text-foreground"
        >
          ← Clients
        </Link>
        <ApiErrorPanel problem={problem} />
      </>
    );
  }

  const sent = (shipments?.data ?? []).filter((s) => s.sender?.id === id);
  const received = (shipments?.data ?? []).filter((s) => s.recipient?.id === id);

  const locale = await currentLocale();
  const dossier = buildDossier(
    {
      customer,
      shipments: shipments?.data ?? [],
      quotes,
      requests,
      incidents,
    },
    DOSSIER_TONES[locale],
  );

  return (
    <>
      <Link
        href="/admin/customers"
        className="text-sm text-muted hover:text-foreground"
      >
        ← Clients
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {customer.fullName}
            </h1>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                customer.isActive
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-surface-2 text-muted"
              }`}
            >
              {customer.isActive ? "Actif" : "Inactif"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {customer.type === "COMPANY" ? "Entreprise" : "Particulier"} ·{" "}
            {customer.phone}
            {customer.city ? ` · ${customer.city}` : ""}
            {customer.country ? ` · ${getCountry(customer.country)?.name ?? customer.country}` : ""}
          </p>
        </div>
        <Link
          href={`/client?tel=${encodeURIComponent(customer.phone)}`}
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:border-brand"
        >
          {text("customers-[id]/voir-son-espace-client")}
        </Link>
      </div>

      <div className="mt-5">
        <CustomerEditForm customer={customer} />
      </div>

      {/* ------------------------------------------------------------ */}
      {/* Dossier : ce qui bouge, ce qui reste à faire, et quand.        */}
      {/* ------------------------------------------------------------ */}
      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          {
            label: text("customers-[id]/expeditions"),
            value: dossier.stats.shipments,
            hint: `${dossier.stats.sent} envoyées · ${dossier.stats.received} reçues`,
            tone: "neutral" as const,
          },
          {
            label: "En circulation",
            value: dossier.stats.inTransit,
            hint: `${dossier.stats.delivered} livrées`,
            tone: dossier.stats.inTransit > 0 ? ("good" as const) : ("neutral" as const),
          },
          {
            label: "Incidents ouverts",
            value: dossier.stats.openIncidents,
            hint: `${dossier.stats.incidents} au total`,
            tone: dossier.stats.openIncidents > 0 ? ("warn" as const) : ("neutral" as const),
          },
          {
            label: "Devis",
            value: dossier.stats.quotes,
            hint: `${dossier.stats.pendingRequests} demande(s) en attente`,
            tone: "neutral" as const,
          },
          {
            label: text("customers-[id]/volume-facture"),
            value: formatMoney(dossier.stats.billed),
            hint: `${dossier.stats.currency} · client depuis ${formatDate(customer.createdAt)}`,
            tone: "neutral" as const,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`rounded-xl border p-4 ${
              stat.tone === "warn"
                ? "border-amber-300 bg-amber-500/15"
                : stat.tone === "good"
                  ? "border-emerald-500/30 bg-emerald-500/15/60"
                  : "border-line bg-surface"
            }`}
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {stat.label}
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{stat.value}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted">{stat.hint}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <DossierTimeline entries={dossier.timeline} text={text} />

        <div className="space-y-4">
          <ShipmentList text={text} title={text("customers-[id]/expeditions-envoyees")} items={sent} />
          <ShipmentList text={text} title={text("customers-[id]/colis-recus")} items={received} />
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <DossierTable
          title="Devis"
          empty="Aucune demande de devis pour ce client."
          rows={dossier.quotes.map((quote) => ({
            id: quote.id,
            at: quote.createdAt,
            title: quote.reference,
            detail: [quote.originCity, quote.destinationCity].filter(Boolean).join(" → "),
            badge: DOSSIER_TONES[locale].quote[quote.status] ?? quote.status,
            href: "/admin/quotes",
          }))}
        />
        <DossierTable
          title="Demandes de livraison"
          empty="Aucune demande de livraison."
          rows={dossier.requests.map((request) => ({
            id: request.id,
            at: request.createdAt,
            title: request.description,
            detail: [request.pickupCity, request.recipientCity]
              .filter(Boolean)
              .join(" → "),
            badge:
              DOSSIER_TONES[locale].request[request.status] ?? request.status,
            href: "/admin/delivery-requests",
          }))}
        />
      </div>

      <div className="mt-4">
        <CustomerDanger customer={customer} />
      </div>

      {(customer.address || customer.email || customer.notes) && (
        <section className="mt-4 rounded-xl border border-line bg-surface p-5 text-sm">
          <h2 className="text-sm font-semibold">{text("customers-[id]/coordonnees")}</h2>
          <dl className="mt-3 space-y-2">
            {customer.email && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">Email</dt>
                <dd>{customer.email}</dd>
              </div>
            )}
            {customer.address && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">{text("settings/adresse")}</dt>
                <dd className="text-right">{customer.address}</dd>
              </div>
            )}
            {customer.notes && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">Notes</dt>
                <dd className="text-right">{customer.notes}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
    </>
  );
}

/**
 * Chronologie du dossier.
 *
 * Une seule colonne, du plus récent au plus ancien : c'est l'ordre dans lequel
 * on répond au téléphone (« le colis est parti mardi, il est bloqué en
 * douane depuis jeudi »). Chaque ligne mène à l'écran de traitement.
 */
function DossierTimeline({
  entries,
  text,
}: {
  entries: DossierEntry[];
  text: AdminTranslator;
}) {
  /*
   * Icônes SVG de la maison, pas des émojis : selon la police du poste, un
   * émoji sort en carré vide — un dossier client ne peut pas s'offrir ce genre
   * de trou.
   */
  const Icon: Record<DossierEntry["kind"], (props: { className?: string }) => React.JSX.Element> = {
    expedition: IconPackage,
    devis: IconReceipt,
    demande: IconTruck,
    incident: IconClock,
    compte: IconPerson,
  };

  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{text("customers-[id]/dossier-du-client")}</h2>
        <span className="text-xs text-muted">{entries.length} {text("customers-[id]/mouvements")}</span>
      </div>
      <ol className="divide-y divide-line">
        {entries.map((entry) => {
          const content = (
            <>
              <span
                aria-hidden
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${
                  entry.tone === "warn"
                    ? "bg-amber-500/20 text-amber-300"
                    : entry.tone === "good"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-black/[0.04] text-muted"
                }`}
              >
                {(() => {
                  const Glyph = Icon[entry.kind];
                  return <Glyph className="size-3.5" />;
                })()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{entry.title}</p>
                {entry.detail && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                    {entry.detail}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                {entry.badge && (
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      entry.tone === "warn"
                        ? "bg-amber-500/20 text-amber-300"
                        : entry.tone === "good"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-surface-2 text-muted"
                    }`}
                  >
                    {entry.badge}
                  </span>
                )}
                <p className="mt-1 text-[11px] text-muted">
                  {formatDate(entry.at)}
                </p>
              </div>
            </>
          );

          return (
            <li key={entry.id}>
              {entry.href ? (
                <Link
                  href={entry.href}
                  className="flex items-start gap-3 px-4 py-3 hover:bg-black/[0.015]"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex items-start gap-3 px-4 py-3">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Petite table de dossier : devis, demandes. Dit explicitement « rien ». */
function DossierTable({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: {
    id: string;
    at: string;
    title: string;
    detail: string;
    badge: string;
    href: string;
  }[];
}) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-muted">{rows.length}</span>
      </div>
      {rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={row.href}
                className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-black/[0.015]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{row.title}</p>
                  <p className="text-xs text-muted">{row.detail || "—"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="rounded-full bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium">
                    {row.badge}
                  </span>
                  <p className="mt-1 text-[11px] text-muted">
                    {formatDate(row.at)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ShipmentList({
  text,
  title,
  items,
}: {
  text: AdminTranslator;
  title: string;
  items: Shipment[];
}) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-muted">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">{text("customers-[id]/aucune-expedition")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((shipment) => (
            <li key={shipment.id}>
              <Link
                href={`/admin/shipments/${shipment.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/[0.015]"
              >
                <div>
                  <p className="font-mono text-xs font-semibold text-brand">
                    {shipment.trackingNumber}
                  </p>
                  <p className="text-xs text-muted">
                    {shipment.description ?? "—"}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge status={shipment.status} />
                  <p className="mt-1 text-[11px] text-muted">
                    {formatDate(shipment.createdAt)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
