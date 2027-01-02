import { button } from "@/app/fournisseur/styles";
import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  PaymentBadge,
  PriorityBadge,
  StatusBadge,
} from "@/components/status-badge";
import {
  formatDate,
  formatMoney,
  getDeliveryProof,
  getProfile,
  getShipment,
  getShipmentNotifications,
  getShipmentWhatsapp,
  STATUS_FLOW,
  STATUS_LABELS,
  type WhatsappShipmentView,
} from "@/lib/api";
import { flag } from "@/lib/flag";
import { countryName } from "@mb/shared";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { NotifyPanel } from "./notify-panel";
import { WhatsappPanel } from "./whatsapp-panel";
import { ShipmentEditForm } from "./edit-form";
import { StatusForm } from "./status-form";
import { DeliveryForm } from "./delivery-form";
import { DeliveryProofCard } from "@/components/delivery-proof-card";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/** État vide d'un canal : aucun message connu pour ce dossier. */
const emptyChannel = {
  status: null,
  ok: false,
  rank: 0,
  recipient: null,
  lastAt: null,
  messageId: null,
};

export default async function ShipmentDetail({
  params,
  searchParams,
}: PageProps<"/admin/shipments/[id]">) {
  const locale = await currentLocale();
  const text = adminText(locale);
  const { id } = await params;
  const query = await searchParams;
  const justCreated = query.created === "1";
  // L'API jointe ignorait un champ récent (propriétaire du colis) : le colis
  // est bien enregistré, mais aucun message automatique n'est parti.
  const outdatedApi = query.notice === "outdated-api";

  const session = await readSession();

  let shipment: Awaited<ReturnType<typeof getShipment>> | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    shipment = await getShipment(id, session);
  } catch (cause) {
    // Une panne d'API ne signifie pas « expédition introuvable » : afficher la
    // cause plutôt qu'une 404 trompeuse.
    problem = await describeApiProblem(cause);
  }

  if (!shipment) {
    if (!problem) notFound();

    return (
      <>
        <Link
          href="/admin/shipments"
          className="text-sm text-muted hover:text-foreground"
        >
          {text("shipments-[id]/expeditions")}
        </Link>
        <ApiErrorPanel problem={problem} />
      </>
    );
  }

  const notifications = await getShipmentNotifications(id, session).catch(
    () => [],
  );

  // WhatsApp : messages du dossier et état des trois canaux. Une panne de ce
  // canal ne doit pas masquer le dossier — le panneau reste alors vide, avec
  // son message d'attente.
  const whatsapp: WhatsappShipmentView = await getShipmentWhatsapp(id, session).catch(
    () => ({
      messages: [],
      channels: {
        whatsapp: emptyChannel,
        sms: emptyChannel,
        email: emptyChannel,
      },
    }),
  );

  // Le bouton d'envoi suit les permissions réelles : sans `shipments.status`,
  // l'agent lit l'historique mais ne déclenche aucun message.
  const profile = await getProfile(session).catch(() => null);
  const canSend =
    profile?.effectivePermissions?.includes("shipments.status") ?? false;

  // Un échec ici ne masque pas la fiche : la remise n'est simplement pas offerte.
  const delivery = await getDeliveryProof(id, session).catch(() => null);

  const currentIndex = STATUS_FLOW.indexOf(shipment.status);
  const terminal = ["CANCELLED", "RETURNED"].includes(shipment.status);
  const events = shipment.events ?? [];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/shipments"
            className="text-sm text-muted transition-colors hover:text-foreground"
          >
            {text("shipments-[id]/expeditions")}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-xl font-semibold tracking-tight sm:text-2xl">
              {shipment.trackingNumber}
            </h1>
            <StatusBadge status={shipment.status} />
            <PriorityBadge priority={shipment.priority} />
            <PaymentBadge status={shipment.paymentStatus} />
          </div>
          <p className="mt-1 text-sm text-muted">
            Créée le {formatDate(shipment.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Talons d'expédition : un par carton, au format du dépôt. */}
          <PrintLink href={`/admin/etiquettes/${shipment.id}`} className={button}>
            {text("impression/talons-lien")}
          </PrintLink>
          <PrintLink href="/admin/rapport/recu" params={{ id: shipment.id }}>
            {text("impression/recu-lien")}
          </PrintLink>
          <Link
            href={`/suivi?numero=${shipment.trackingNumber}`}
            className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold transition-colors hover:border-brand"
          >
            {text("shipments/[id]/voir-le-suivi-public")}
          </Link>
        </div>
      </div>

      {justCreated && (
        <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 p-4 text-sm text-emerald-200">
          Expédition créée. Numéro de suivi :{" "}
          <strong className="font-mono">{shipment.trackingNumber}</strong> {text("shipments-[id]/a-communiquer-au-client")}
        </div>
      )}

      {outdatedApi && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-500/15 p-4 text-sm text-amber-200">
          <p className="font-semibold">
            {text("shipments-[id]/colis-enregistre-e-mail-du-proprietaire-non-pr")}
          </p>
          <p className="mt-1 leading-relaxed">
            La version de l&apos;API déployée ne connaît pas encore l&apos;adresse
            du propriétaire du colis. Le reçu n&apos;a donc pas été envoyé. Le
            colis existe et reste consultable ; la remise du reçu se fait depuis
            le panneau de notification ci-contre.
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-4">
          {!terminal && (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">Progression</h2>
              <ol className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {STATUS_FLOW.map((step, index) => {
                  const done = index <= currentIndex;
                  return (
                    <li key={step}>
                      <span
                        className={`block h-1.5 w-full rounded-full ${
                          done ? "bg-brand" : "bg-line"
                        }`}
                      />
                      <span
                        className={`mt-1.5 block text-[13px] leading-tight ${
                          done ? "font-medium" : "text-muted"
                        }`}
                      >
                        {STATUS_LABELS[step]}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {delivery?.deliverable && canSend && (
            <DeliveryForm
              id={shipment.id}
              recipientName={shipment.recipient?.fullName ?? ""}
            />
          )}
          {delivery?.proof ? (
            <DeliveryProofCard proof={delivery.proof} locale={locale} />
          ) : (
            delivery &&
            shipment.status === "DELIVERED" && (
              <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
                {text("proof/ancien")}
              </p>
            )
          )}

          <StatusForm
            key={shipment.status}
            id={shipment.id}
            current={shipment.status}
            defaultLocation={shipment.destinationAgency?.city ?? ""}
          />

          <ShipmentEditForm shipment={shipment} />

          <WhatsappPanel
            shipmentId={shipment.id}
            messages={whatsapp.messages}
            channels={whatsapp.channels}
            recipientPhone={shipment.recipient?.phone ?? ""}
            canSend={canSend}
          />

          <NotifyPanel
            shipmentId={shipment.id}
            history={notifications}
            recipientEmail={shipment.recipient?.email ?? null}
            recipientPhone={shipment.recipient?.phone ?? ""}
            ownerEmail={shipment.ownerEmail ?? null}
            notifyEmail={shipment.notifyEmail ?? null}
          />

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">
              Historique ({events.length})
            </h2>
            <ol className="mt-4 space-y-4">
              {[...events].reverse().map((event, index) => (
                <li
                  key={`${event.status}-${event.createdAt}-${index}`}
                  className="flex gap-3"
                >
                  <div className="flex flex-col items-center">
                    <span
                      className={`mt-1 size-2.5 shrink-0 rounded-full ${
                        index === 0 ? "bg-brand" : "bg-line"
                      }`}
                    />
                    {index < events.length - 1 && (
                      <span className="my-1 w-px flex-1 bg-line" />
                    )}
                  </div>
                  <div className="pb-1">
                    <p className="text-sm font-medium">
                      {STATUS_LABELS[event.status]}
                    </p>
                    {event.note && (
                      <p className="text-sm text-muted">{event.note}</p>
                    )}
                    <p className="mt-0.5 text-xs text-muted">
                      {formatDate(event.createdAt)}
                      {event.location ? ` · ${event.location}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">{text("finance/th-colis")}</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <Row label="Contenu" value={shipment.description ?? "—"} />
              <Row label={text("shipments-[id]/quantite")} value={String(shipment.quantity)} />
              <Row
                label="Poids"
                value={shipment.weightKg ? `${shipment.weightKg} kg` : "—"}
              />
              <Row
                label="Prix"
                value={formatMoney(shipment.price, shipment.currency)}
              />
              {shipment.extras?.map((line) => (
                <Row
                  key={line.label}
                  label={`dont ${line.label}`}
                  value={formatMoney(line.amount, shipment.currency)}
                />
              ))}
              <Row
                label={text("shipments-[id]/livraison-prevue")}
                value={formatDate(shipment.expectedAt)}
              />
              <Row label={text("shipments-[id]/livree-le")} value={formatDate(shipment.deliveredAt)} />
            </dl>
            {shipment.notes && (
              <p className="mt-3 rounded-lg bg-black/[0.03] p-2 text-xs text-muted">
                {shipment.notes}
              </p>
            )}

            {/* Photo du colis : prise au dépôt depuis l'appareil ou la galerie.
                Affichée en clair pour que le guichet reconnaisse la
                marchandise sans ouvrir un fichier. */}
            {shipment.photoUrl && (
              <div className="mt-3">
                <p className="text-xs text-muted">{text("shipments/[id]/photo-du-colis")}</p>
                <a
                  href={shipment.photoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block w-fit"
                  title={text("shipments-[id]/ouvrir-la-photo-en-grand")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shipment.photoUrl}
                    alt={`Photo du colis ${shipment.trackingNumber}`}
                    className="size-28 rounded-lg border border-line object-cover"
                  />
                </a>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">Trajet</h2>
            {/* Le trajet vient de la ville saisie au dépôt, l'agence n'est
                qu'un complément : un colis « Guangzhou → Brazzaville » sans
                agence de départ affichait deux tirets. */}
            <div className="mt-3 flex items-start gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">{text("shipments-[id]/depart")}</p>
                <p className="flex items-center gap-1.5 font-medium">
                  <span aria-hidden>{flag(shipment.originCountry)}</span>
                  <span className="truncate">
                    {shipment.originCity ?? shipment.originAgency?.city ?? "—"}
                  </span>
                </p>
                <p className="text-xs text-muted">
                  {shipment.originCity
                    ? countryName(shipment.originCountry)
                    : (shipment.originAgency?.name ?? "—")}
                </p>
              </div>
              <span className="pt-4 text-muted">→</span>
              <div className="min-w-0 flex-1 text-right">
                <p className="text-xs text-muted">{text("shipments-[id]/arrivee")}</p>
                <p className="flex items-center justify-end gap-1.5 font-medium">
                  <span className="truncate">
                    {shipment.destinationCity ??
                      shipment.destinationAgency?.city ??
                      "—"}
                  </span>
                  <span aria-hidden>{flag(shipment.destinationCountry)}</span>
                </p>
                <p className="text-xs text-muted">
                  {shipment.destinationCity
                    ? countryName(shipment.destinationCountry)
                    : (shipment.destinationAgency?.name ?? "—")}
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-line pt-3 text-sm">
              <p className="text-xs text-muted">Livreur</p>
              <p className="font-medium">
                {shipment.courier?.fullName ?? text("shipments-[id]/non-affecte")}
              </p>
              {shipment.courier?.phone && (
                <p className="text-xs text-muted">{shipment.courier.phone}</p>
              )}
            </div>
          </section>

          <ItinerarySection text={text} shipment={shipment} />

          <QueueSection text={text} shipment={shipment} />

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">
              Expéditeur et destinataire
            </h2>
            <div className="mt-3 space-y-3 text-sm">
              <div>
                <p className="text-xs text-muted">{text("shipments-[id]/expediteur")}</p>
                {shipment.sender ? (
                  <Link
                    href={`/admin/customers/${shipment.sender.id}`}
                    className="font-medium text-brand hover:underline"
                  >
                    {shipment.sender.fullName}
                  </Link>
                ) : (
                  <span className="font-medium">—</span>
                )}
                <p className="text-xs text-muted">
                  {shipment.sender?.phone ?? "—"}
                </p>
              </div>
              <div className="border-t border-line pt-2">
                <p className="text-xs text-muted">Destinataire</p>
                {shipment.recipient ? (
                  <Link
                    href={`/admin/customers/${shipment.recipient.id}`}
                    className="font-medium text-brand hover:underline"
                  >
                    {shipment.recipient.fullName}
                  </Link>
                ) : (
                  <span className="font-medium">—</span>
                )}
                <p className="text-xs text-muted">
                  {shipment.recipient?.phone ?? "—"}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function Row({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-right text-sm font-medium">{value}</dd>
    </div>
  );
}

/** Libellés des étapes d'itinéraire, dans la langue de l'écran. */
const stopStatusLabels = (text: AdminTranslator): Record<string, string> => ({
  ANNOUNCED: text("shipments-[id]/transmis-non-recu"),
  DEPARTED: text("shipments-[id]/parti"),
  RECEIVED: text("shipments-[id]/recu-physiquement"),
  TRANSFERRED: text("shipments-[id]/transfere"),
  CLOSED: text("shipments-[id]/cloture"),
});

/**
 * Itinéraire multi-étapes.
 *
 * La distinction « transmis » / « reçu » est affichée telle quelle : c'est la
 * garantie demandée qu'une transmission informatique ne vaut jamais réception.
 */
function ItinerarySection({
  text,
  shipment,
}: {
  text: AdminTranslator;
  shipment: NonNullable<Awaited<ReturnType<typeof getShipment>>>;
}) {
  const STOP_STATUS_LABELS = stopStatusLabels(text);
  const stops = shipment.stops ?? [];
  if (stops.length === 0) return null;

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("shipments-[id]/itineraire")}</h2>
      <ol className="mt-3 space-y-3">
        {stops.map((stop, index) => (
          <li key={stop.id} className="flex gap-3 text-sm">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-xs font-semibold">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="font-medium">
                {stop.agencyId === shipment.originAgency?.id
                  ? (shipment.originAgency?.city ?? text("shipments-[id]/depart"))
                  : stop.agencyId === shipment.destinationAgency?.id
                    ? (shipment.destinationAgency?.city ?? text("shipments-[id]/arrivee"))
                    : `Étape ${index + 1}`}
              </p>
              <p className="text-xs text-muted">
                {STOP_STATUS_LABELS[stop.status] ?? stop.status}
                {stop.receivedAt
                  ? ` · reçu le ${formatDate(stop.receivedAt)}`
                  : stop.departedAt
                    ? ` · parti le ${formatDate(stop.departedAt)}`
                    : ""}
              </p>
              {stop.receivedByName && (
                <p className="text-[13px] text-muted">
                  Contrôlé par {stop.receivedByName}
                  {stop.weightKg !== null ? ` · ${stop.weightKg} kg` : ""}
                  {stop.condition && stop.condition !== "GOOD"
                    ? ` · état ${stop.condition}`
                    : ""}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** File d'envoi des messages client, dans la langue de l'écran. */
const queueLabels = (text: AdminTranslator): Record<string, string> => ({
  PENDING: text("shipments-[id]/en-attente"),
  SENDING: text("shipments-[id]/en-cours"),
  SENT: text("shipments-[id]/envoye-2"),
  DELIVERED: text("shipments-[id]/distribue"),
  FAILED: text("shipments-[id]/echec-2"),
  RETRY: text("shipments-[id]/nouvelle-tentative"),
  SKIPPED: text("shipments-[id]/non-envoye"),
});

/** Messages client du dossier (file d'envoi), avec motif d'échec. */
function QueueSection({
  text,
  shipment,
}: {
  text: AdminTranslator;
  shipment: NonNullable<Awaited<ReturnType<typeof getShipment>>>;
}) {
  const QUEUE_LABELS = queueLabels(text);
  const entries = shipment.notifications ?? [];
  if (entries.length === 0) return null;

  const order: Record<string, number> = {
    FAILED: 0,
    RETRY: 1,
    PENDING: 2,
    SENDING: 3,
    SENT: 4,
    DELIVERED: 5,
    SKIPPED: 6,
  };
  const sorted = [...entries].sort(
    (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9),
  );

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("shipments/[id]/messages-client")}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {sorted.slice(0, 8).map((entry) => (
          <li key={entry.id} className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {entry.subject ?? entry.event}
              </p>
              <p className="text-xs text-muted">
                {entry.channel.toUpperCase()} · {entry.recipient ?? "—"} ·{" "}
                {formatDate(entry.createdAt)}
              </p>
              {entry.lastError && (
                <p className="text-[13px] text-red-600">{entry.lastError}</p>
              )}
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                entry.status === "SENT" || entry.status === "DELIVERED"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : entry.status === "FAILED"
                    ? "bg-red-50 text-red-700"
                    : entry.status === "SKIPPED"
                      ? "bg-surface-2 text-muted"
                      : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {QUEUE_LABELS[entry.status] ?? entry.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
