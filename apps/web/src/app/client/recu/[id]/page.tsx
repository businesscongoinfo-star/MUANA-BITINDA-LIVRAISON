import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDate,
  formatMoney,
  getPublicReceipt,
  PAYMENT_LABELS,
  PRIORITY_LABELS,
} from "@/lib/api";
import { PrintButton } from "./print-button";

export const instant = false;

export default async function ReceiptPage({
  params,
  searchParams,
}: PageProps<"/client/recu/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const raw = query.tel;
  const tel = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  // Le reçu porte le prix : il exige le téléphone du client (expéditeur ou
  // destinataire), exactement comme l'espace client.
  if (!tel) redirect("/client");

  const shipment = await getPublicReceipt(id, tel);
  if (!shipment) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/client?tel=${encodeURIComponent(tel)}`}
          className="text-sm text-muted hover:text-foreground"
        >
          ← Mon espace
        </Link>
        <div className="flex items-center gap-2">
          <a
            href={`/client/recu/${shipment.id}/pdf?tel=${encodeURIComponent(tel)}`}
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold transition-colors hover:border-brand hover:text-brand-dark"
          >
            Télécharger le PDF
          </a>
          <PrintButton />
        </div>
      </div>

      <article className="rounded-2xl border border-line bg-surface p-8 print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3">
            <Logo size="md" />
            <div>
              <p className="text-sm font-semibold">Muana Bitinda Logistique</p>
              <p className="text-xs text-muted">
                Brazzaville &amp; Pointe-Noire
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-muted">
              Reçu d&apos;expédition
            </p>
            <p className="font-mono text-sm font-semibold">
              {shipment.trackingNumber}
            </p>
            <p className="text-xs text-muted">
              {formatDate(shipment.createdAt)}
            </p>
          </div>
        </header>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <StatusBadge status={shipment.status} />
          <span className="text-xs text-muted">
            Priorité : {PRIORITY_LABELS[shipment.priority]}
          </span>
          <span className="text-xs text-muted">
            Paiement : {PAYMENT_LABELS[shipment.paymentStatus]}
          </span>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <Block title="Expéditeur">
            <p className="text-sm font-medium">{shipment.sender.fullName}</p>
            <p className="text-xs text-muted">{shipment.sender.phone}</p>
            {shipment.sender.city && (
              <p className="text-xs text-muted">{shipment.sender.city}</p>
            )}
          </Block>
          <Block title="Destinataire">
            <p className="text-sm font-medium">{shipment.recipient.fullName}</p>
            <p className="text-xs text-muted">{shipment.recipient.phone}</p>
            {shipment.recipient.city && (
              <p className="text-xs text-muted">{shipment.recipient.city}</p>
            )}
          </Block>
          <Block title="Trajet">
            <p className="text-sm font-medium">
              {shipment.originAgency?.city ?? "—"} →{" "}
              {shipment.destinationAgency?.city ?? "—"}
            </p>
            <p className="text-xs text-muted">
              {shipment.originAgency?.name ?? ""} →{" "}
              {shipment.destinationAgency?.name ?? ""}
            </p>
          </Block>
          <Block title="Colis">
            <p className="text-sm font-medium">{shipment.description ?? "—"}</p>
            <p className="text-xs text-muted">
              {shipment.quantity} colis ·{" "}
              {shipment.weightKg ? `${shipment.weightKg} kg` : "poids non pesé"}
            </p>
          </Block>
        </div>

        <table className="mt-6 w-full border-t border-line text-sm">
          <tbody>
            <Row label="Prix de l'expédition">
              {formatMoney(shipment.price, shipment.currency)}
            </Row>
            <Row label="Statut du paiement">
              {PAYMENT_LABELS[shipment.paymentStatus]}
            </Row>
            <Row label="Livraison prévue">
              {formatDate(shipment.expectedAt)}
            </Row>
            <Row label="Livré le">{formatDate(shipment.deliveredAt)}</Row>
          </tbody>
        </table>

        <footer className="mt-6 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
          Conservez ce reçu et votre numéro de suivi. Le suivi public est
          disponible à tout moment avec le numéro{" "}
          <span className="font-mono">{shipment.trackingNumber}</span>.
          <br />
          Merci de confier vos colis à Muana Bitinda Livraison.
        </footer>
      </article>
    </main>
  );
}

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-muted">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <tr className="border-b border-line last:border-0">
      <th className="py-2 text-left text-xs font-normal text-muted">{label}</th>
      <td className="py-2 text-right text-sm font-medium">{children}</td>
    </tr>
  );
}
