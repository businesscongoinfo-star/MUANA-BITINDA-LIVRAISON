import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  getClientMe,
  listClientShipments,
  PAYMENT_LABELS,
  PRIORITY_LABELS,
  type ClientAccount,
  type Shipment,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export const instant = false;
export const metadata = { title: "Détail du colis" };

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

  const recipient = shipment.recipient;
  const steps = [
    { label: "Enregistré", done: true },
    { label: "Confirmé", done: Boolean(shipment.status !== "PENDING") },
    {
      label: "Récupéré",
      done: Boolean(shipment.pickedUpAt) || ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(shipment.status),
    },
    {
      label: "En transit",
      done: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(shipment.status),
    },
    {
      label: "Livré",
      done: shipment.status === "DELIVERED",
    },
  ];

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <nav className="text-xs text-muted">
          <Link href="/compte/espace" className="hover:text-brand-dark">
            Mon espace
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
              {shipment.description ?? "Contenu non renseigné"}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <StatusBadge status={shipment.status} />
            <Link
              href={`/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`}
              className="text-xs font-medium text-brand hover:underline"
            >
              Vue publique du suivi
            </Link>
          </div>
        </header>

        {/* Progression : uniquement des étapes réellement atteintes. */}
        <ol className="mt-6 flex flex-wrap gap-2">
          {steps.map((step) => (
            <li
              key={step.label}
              className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                step.done
                  ? "bg-brand text-white"
                  : "border border-line text-muted"
              }`}
            >
              {step.label}
            </li>
          ))}
        </ol>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Détails
            </h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              <Row label="Priorité" value={PRIORITY_LABELS[shipment.priority]} />
              <Row
                label="Quantité"
                value={`${shipment.quantity} colis`}
              />
              <Row
                label="Poids"
                value={shipment.weightKg ? `${shipment.weightKg} kg` : "—"}
              />
              <Row
                label="Prix"
                value={formatMoney(shipment.price, shipment.currency)}
              />
              <Row
                label="Paiement"
                value={PAYMENT_LABELS[shipment.paymentStatus]}
              />
            </dl>
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Dates et destinataire
            </h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              <Row label="Déposé le" value={formatDate(shipment.createdAt)} />
              <Row
                label="Arrivée prévue"
                value={shipment.expectedAt ? formatDate(shipment.expectedAt) : "—"}
              />
              <Row
                label="Livré le"
                value={shipment.deliveredAt ? formatDate(shipment.deliveredAt) : "—"}
              />
              <Row label="Destinataire" value={recipient.fullName} />
              <Row label="Téléphone" value={recipient.phone} />
            </dl>
          </div>
        </section>

        <div className="mt-6 flex flex-wrap gap-2">
          {account?.phone && (
            <Link
              href={`/client/recu/${shipment.id}?tel=${encodeURIComponent(account.phone)}`}
              className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-brand"
            >
              Ouvrir le reçu
            </Link>
          )}
          <Link
            href="/compte/espace/support"
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Signaler un problème sur ce colis
          </Link>
        </div>

        <p className="mt-8 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">
          Un prix ou un délai ne se déduit pas d’un barème : ce qui est affiché
          ici est ce que l’agence a réellement enregistré sur ce colis.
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
