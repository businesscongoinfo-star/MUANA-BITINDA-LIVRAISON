import Link from "next/link";
import { ghost } from "@/app/fournisseur/styles";
import { PrintButton } from "@/components/print-button";
import { adminText } from "@/lib/i18n/screens";
import { notFound, redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, formatMoney, getPublicReceipt, type PaymentStatus } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { brand } from "@/lib/brand";

export const instant = false;

export default async function ReceiptPage({
  params,
  searchParams,
}: PageProps<"/client/recu/[id]">) {
  const { id } = await params;
  const locale = await currentLocale();
  const t = dictionary(locale).receipt;
  const query = await searchParams;
  const raw = query.tel;
  const tel = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  // Le reçu porte le prix : il exige le téléphone du client (expéditeur ou
  // destinataire), exactement comme l'espace client.
  if (!tel) redirect("/client");

  const shipment = await getPublicReceipt(id, tel);
  if (!shipment) notFound();
  const pdf = `/client/recu/${shipment.id}/pdf?tel=${encodeURIComponent(tel)}`;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-5 sm:py-10">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/client?tel=${encodeURIComponent(tel)}`}
          className="text-sm text-muted hover:text-foreground"
        >
          {t.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {/* Un lien simple : les navigateurs intégrés ne savent pas
              enregistrer le fichier renvoyé par un formulaire. Le numéro est
              déjà dans l'adresse de cette page. */}
          <a href={pdf} className={ghost}>
            {adminText(locale)("impression/pdf")}
          </a>
          <PrintButton label={t.print} pdf={pdf} />
        </div>
      </div>

      <article className="rounded-2xl border border-line bg-surface p-4 print:border-0 print:p-0 sm:p-8">
        <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3">
            <Logo size="md" />
            <div>
              <p className="text-sm font-semibold">{brand().name}</p>
              <p className="text-xs text-muted">
                Brazzaville &amp; Pointe-Noire
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted">
              {t.title}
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
          <StatusBadge status={shipment.status} locale={locale} />
          <span className="text-xs text-muted">
            {t.priority} : {dictionary(locale).priority[shipment.priority]}
          </span>
          <span className="text-xs text-muted">
            {t.payment} :{" "}
            {dictionary(locale).payment[shipment.paymentStatus as PaymentStatus]}
          </span>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <Block title={t.sender}>
            <p className="text-sm font-medium">
              {shipment.sender?.fullName ?? "—"}
            </p>
            <p className="text-xs text-muted">
              {shipment.sender?.phone ?? "—"}
            </p>
            {shipment.sender?.city && (
              <p className="text-xs text-muted">{shipment.sender.city}</p>
            )}
          </Block>
          <Block title={t.recipient}>
            <p className="text-sm font-medium">
              {shipment.recipient?.fullName ?? "—"}
            </p>
            <p className="text-xs text-muted">
              {shipment.recipient?.phone ?? "—"}
            </p>
            {shipment.recipient?.city && (
              <p className="text-xs text-muted">{shipment.recipient.city}</p>
            )}
          </Block>
          <Block title={t.route}>
            <p className="text-sm font-medium">
              {shipment.originAgency?.city ?? shipment.originCity ?? "—"} →{" "}
              {shipment.destinationAgency?.city ?? shipment.destinationCity ?? "—"}
            </p>
            {(shipment.originAgency || shipment.destinationAgency) && (
              <p className="text-xs text-muted">
                {[shipment.originAgency?.name, shipment.destinationAgency?.name]
                  .filter(Boolean)
                  .join(" → ")}
              </p>
            )}
          </Block>
          <Block title={t.parcel}>
            <p className="text-sm font-medium">{shipment.description ?? "—"}</p>
            <p className="text-xs text-muted">
              {t.bundles(shipment.quantity)} ·{" "}
              {shipment.weightKg ? `${shipment.weightKg} kg` : t.noWeight}
            </p>
          </Block>
        </div>

        <table className="mt-6 w-full border-t border-line text-sm">
          <tbody>
            <Row label={t.price}>
              {formatMoney(shipment.price, shipment.currency)}
            </Row>
            {shipment.extras?.map((line) => (
              <Row key={line.label} label={`dont ${line.label}`}>
                {formatMoney(line.amount, shipment.currency)}
              </Row>
            ))}
            <Row label={t.paymentStatus}>
              {dictionary(locale).payment[shipment.paymentStatus as PaymentStatus]}
            </Row>
            <Row label={t.expected}>
              {formatDate(shipment.expectedAt)}
            </Row>
            <Row label={t.deliveredOn}>{formatDate(shipment.deliveredAt)}</Row>
          </tbody>
        </table>

        <footer className="mt-6 border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
          {t.keepAndTrack}{" "}
          <span className="font-mono">{shipment.trackingNumber}</span>.
          <br />
          {t.thanks}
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
      <p className="text-[13px] text-muted">{title}</p>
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
