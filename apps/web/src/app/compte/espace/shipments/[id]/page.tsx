import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  getClientDeliveryProof,
  getClientMe,
  listClientShipments,
  PAYMENT_LABELS,
  PRIORITY_LABELS,
  type ClientAccount,
  type Shipment,
} from "@/lib/api";
import { DeliveryProofCard } from "@/components/delivery-proof-card";
import { readSession } from "@/lib/server-api";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { currentDictionary, currentLocale } from "@/lib/i18n/server";

export const instant = false;
/*
 * Le détail d'un colis suit la langue du client : le libellé était figé en
 * français alors que le reste de l'espace client est traduit.
 */
export async function generateMetadata() {
  const { t } = await currentDictionary();
  return { title: t.clientSpace.shipment.shipmentTitle };
}

/**
 * Fiche d'un colis, vue par son propriétaire.
 *
 * Les données sont relues depuis `GET /client/shipments` (borné par le `uid`
 * du titulaire) puis filtrées ici par identifiant : l'URL ne donne aucun droit,
 * un colis d'un autre client répond 404.
 */
export default async function ClientShipmentDetail({
  params,
}: { params: Promise<{ id: string }>; }) {
  const { id } = await params;
  const { t } = await currentDictionary();
  const session = await readSession();
  if (!session.token) {
    redirect(`/compte?next=/compte/espace/shipments/${id}`);
  }

  let account: ClientAccount | null = null;
  let shipment: Shipment | null = null;

  try {
    account = await getClientMe(session);
    const page = await listClientShipments(session);
    shipment = page.data.find((row) => row.id === id) ?? null;
  } catch (cause) {
    if (
      cause instanceof ApiError &&
      (cause.status === 401 || cause.status === 403)
    ) {
      redirect(`/compte?next=/compte/espace/shipments/${id}`);
    }
  }

  if (!shipment) notFound();

  const proof =
    shipment.status === "DELIVERED"
      ? await getClientDeliveryProof(id, session).then((data) => data.proof).catch(() => null)
      : null;

  const recipient = shipment.recipient;
  const steps = [
    { label: "Enregistré", done: true },
    { label: "Confirmé", done: Boolean(shipment.status !== "PENDING") },
    {
      label: t.clientSpace.shipment.stepPickedUp,
      done: Boolean(shipment.pickedUpAt) || ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(shipment.status),
    },
    {
      label: t.clientSpace.shipment.stepInTransit,
      done: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(shipment.status),
    },
    {
      label: t.clientSpace.shipment.stepDelivered,
      done: shipment.status === "DELIVERED",
    },
  ];

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <nav className="text-xs text-muted">
          <Link href="/compte/espace" className="hover:text-brand-dark">
            {t.clientSpace.shipment.mySpace}
          </Link>{" "}
          / <span className="text-foreground">{shipment.trackingNumber}</span>
        </nav>

        <header className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-sm text-muted">
              {shipment.trackingNumber}
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
              {shipment.originCity ?? shipment.originCountry} →{" "}
              {shipment.destinationCity ?? shipment.destinationCountry}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {shipment.description ?? t.clientSpace.shipment.noContent}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <StatusBadge status={shipment.status} />
            <Link
              href={`/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`}
              className="text-xs font-medium text-brand hover:underline"
            >
              {t.clientSpace.shipment.publicView}
            </Link>
          </div>
        </header>

        {/* Progression : uniquement des étapes réellement atteintes. */}
        <ol className="mt-6 flex flex-wrap gap-2">
          {steps.map((step) => (
            <li
              key={step.label}
              className={`rounded-full px-3 py-1 text-[13px] font-medium ${
                step.done
                  ? "bg-brand"
                  : "border border-line text-muted"
              }`}
            >
              {step.label}
            </li>
          ))}
        </ol>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-xs font-semibold text-muted">
              {t.clientSpace.shipment.details}
            </h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              <Row label="Priorité" value={PRIORITY_LABELS[shipment.priority]} />
              <Row
                label={t.clientSpace.shipment.quantity}
                value={`${shipment.quantity} ${t.clientSpace.shipment.packages}`}
              />
              <Row
                label={t.clientSpace.shipment.weight}
                value={shipment.weightKg ? `${shipment.weightKg} kg` : "—"}
              />
              <Row
                label={t.clientSpace.shipment.price}
                value={formatMoney(shipment.price, shipment.currency)}
              />
              <Row
                label={t.clientSpace.shipment.payment}
                value={PAYMENT_LABELS[shipment.paymentStatus]}
              />
            </dl>
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-xs font-semibold text-muted">
              {t.clientSpace.shipment.datesAndRecipient}
            </h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              <Row
                label={t.clientSpace.shipment.droppedAt}
                value={formatDate(shipment.createdAt)}
              />
              <Row
                label={t.clientSpace.shipment.expectedAt}
                value={shipment.expectedAt ? formatDate(shipment.expectedAt) : "—"}
              />
              <Row
                label={t.clientSpace.shipment.deliveredAt}
                value={shipment.deliveredAt ? formatDate(shipment.deliveredAt) : "—"}
              />
              <Row
                label={t.clientSpace.shipment.recipient}
                value={recipient?.fullName ?? "—"}
              />
              <Row
                label={t.clientSpace.shipment.phone}
                value={recipient?.phone ?? "—"}
              />
            </dl>
          </div>
        </section>

        {proof && (
          <div className="mt-4">
            <DeliveryProofCard proof={proof} locale={await currentLocale()} />
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          {account?.phone && (
            <Link
              href={`/client/recu/${shipment.id}?tel=${encodeURIComponent(account.phone)}`}
              className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-brand"
            >
              {t.clientSpace.shipment.openReceipt}
            </Link>
          )}
          <Link
            href="/compte/espace/support"
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold hover:bg-brand-dark"
          >
            {t.clientSpace.shipment.reportProblem}
          </Link>
        </div>

        <p className="mt-8 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">
          {t.clientSpace.shipment.priceDisclaimer}
        </p>
      </main>

      <SiteFooter />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-right text-sm">{value}</dd>
    </div>
  );
}
