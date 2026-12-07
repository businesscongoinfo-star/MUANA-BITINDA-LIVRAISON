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
  getShipment,
  getShipmentNotifications,
  STATUS_FLOW,
  STATUS_LABELS,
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
import { ShipmentEditForm } from "./edit-form";
import { StatusForm } from "./status-form";

export const instant = false;

export default async function ShipmentDetail({
  params,
  searchParams,
}: PageProps<"/admin/shipments/[id]">) {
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
          ← Expéditions
        </Link>
        <ApiErrorPanel problem={problem} />
      </>
    );
  }

  const notifications = await getShipmentNotifications(id, session).catch(
    () => [],
  );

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
            ← Expéditions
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
        <Link
          href={`/suivi?numero=${shipment.trackingNumber}`}
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold transition-colors hover:border-brand"
        >
          Voir le suivi public ↗
        </Link>
      </div>

      {justCreated && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          Expédition créée. Numéro de suivi :{" "}
          <strong className="font-mono">{shipment.trackingNumber}</strong> — à
          communiquer au client.
        </div>
      )}

      {outdatedApi && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            Colis enregistré, e-mail du propriétaire non pris en compte.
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
                        className={`mt-1.5 block text-[11px] leading-tight ${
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

          <StatusForm
            id={shipment.id}
            current={shipment.status}
            defaultLocation={shipment.destinationAgency?.city ?? ""}
          />

          <ShipmentEditForm shipment={shipment} />

          <NotifyPanel
            shipmentId={shipment.id}
            history={notifications}
            recipientEmail={shipment.recipient.email ?? null}
            recipientPhone={shipment.recipient.phone}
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
            <h2 className="text-sm font-semibold">Colis</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <Row label="Contenu" value={shipment.description ?? "—"} />
              <Row label="Quantité" value={String(shipment.quantity)} />
              <Row
                label="Poids"
                value={shipment.weightKg ? `${shipment.weightKg} kg` : "—"}
              />
              <Row
                label="Prix"
                value={formatMoney(shipment.price, shipment.currency)}
              />
              <Row
                label="Livraison prévue"
                value={formatDate(shipment.expectedAt)}
              />
              <Row label="Livrée le" value={formatDate(shipment.deliveredAt)} />
            </dl>
            {shipment.notes && (
              <p className="mt-3 rounded-lg bg-black/[0.03] p-2 text-xs text-muted">
                {shipment.notes}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">Trajet</h2>
            {/* Le trajet vient de la ville saisie au dépôt, l'agence n'est
                qu'un complément : un colis « Guangzhou → Brazzaville » sans
                agence de départ affichait deux tirets. */}
            <div className="mt-3 flex items-start gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">Départ</p>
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
                <p className="text-xs text-muted">Arrivée</p>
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
                {shipment.courier?.fullName ?? "Non affecté"}
              </p>
              {shipment.courier?.phone && (
                <p className="text-xs text-muted">{shipment.courier.phone}</p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">Clients</h2>
            <div className="mt-3 space-y-3 text-sm">
              <div>
                <p className="text-xs text-muted">Expéditeur</p>
                <Link
                  href={`/admin/customers/${shipment.sender.id}`}
                  className="font-medium text-brand hover:underline"
                >
                  {shipment.sender.fullName}
                </Link>
                <p className="text-xs text-muted">{shipment.sender.phone}</p>
              </div>
              <div className="border-t border-line pt-2">
                <p className="text-xs text-muted">Destinataire</p>
                <Link
                  href={`/admin/customers/${shipment.recipient.id}`}
                  className="font-medium text-brand hover:underline"
                >
                  {shipment.recipient.fullName}
                </Link>
                <p className="text-xs text-muted">{shipment.recipient.phone}</p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-right text-sm font-medium">{value}</dd>
    </div>
  );
}
