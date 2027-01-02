import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError, getVendorOrder, vendorInvoiceUrl } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { effectiveStatus } from "@/lib/vendor-sales";
import { loadVendor } from "../../data";
import { day, money } from "../../format";
import { LineThumb, NextStep, PaymentLabel } from "../../orders-client";
import { Notice, StatusPill } from "../../ui";
import { card, cardTitle, ghost } from "../../styles";

export const instant = false;
export const metadata = { title: "Commande — ma boutique" };

/** Fiche d'une commande : l'écran où le vendeur prépare réellement. */
export default async function VendorOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await currentLocale();
  const text = adminText(locale);
  const { id } = await params;
  const context = await loadVendor();
  if (!context) notFound();

  const result = await getVendorOrder(id, await readSession()).catch((cause: unknown) =>
    cause instanceof ApiError && cause.status < 500 ? null : ("down" as const),
  );
  if (result === "down") {
    return <Notice tone="danger">{text("vendeur/erreur-chargement")}</Notice>;
  }
  if (!result) notFound();
  const order = result;

  const status = effectiveStatus(order);
  const { customer } = order;
  const note =
    status === "READY"
      ? text("vendeur/attend-remise")
      : status === "DELIVERED"
        ? text("vendeur/est-livree")
        : status === "CANCELLED"
          ? text("vendeur/est-annulee")
          : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/fournisseur/commandes"
          className="text-sm text-muted underline-offset-4 hover:underline"
        >
          ‹ {text("vendeur/retour")}
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex flex-wrap items-center gap-3 text-2xl tabular-nums">
              {order.reference}
              <StatusPill status={status} />
            </h1>
            <p className="mt-1 text-sm text-muted">
              {text("vendeur/recue-le").replace("{date}", day(order.createdAt, locale))}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PrintLink href="/fournisseur/rapport/commande" params={{ id: order.id }}>
              {text("impression/bon-lien")}
            </PrintLink>
            <a href={vendorInvoiceUrl(order.id, true)} className={ghost}>
              {text("vendeur/pdf")}
            </a>
          </div>
        </div>
      </div>

      {note ? (
        <Notice tone={status === "CANCELLED" ? "danger" : "ok"}>{note}</Notice>
      ) : context.can.orders ? (
        <section className={`${card} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <h2 className={cardTitle}>{text("vendeur/etape-suivante")}</h2>
          <NextStep order={order} />
        </section>
      ) : (
        <Notice>{text("vendeur/cmd-lecture")}</Notice>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={card}>
          <h2 className={`${cardTitle} px-5 pt-5`}>{text("vendeur/articles")}</h2>
          <ul className="mt-2 divide-y divide-line">
            {order.lines.map((line) => (
              <li
                key={line.productId ?? line.name}
                className="flex items-center gap-4 px-5 py-3 text-[15px]"
              >
                <LineThumb url={line.imageUrl} className="size-14" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{line.name}</p>
                  <p className="text-sm tabular-nums text-muted">
                    {line.quantity} × {money(line.unitPriceCents, order.currency, locale)}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums">
                  {money(line.lineTotalCents, order.currency, locale)}
                </p>
              </li>
            ))}
          </ul>
          <dl className="space-y-2 border-t border-line p-5 text-[15px]">
            <div className="flex justify-between">
              <dt className="text-muted">{text("vendeur/sous-total")}</dt>
              <dd className="tabular-nums">{money(order.subtotalCents, order.currency, locale)}</dd>
            </div>
            {order.deliveryCents > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted">{text("vendeur/livraison")}</dt>
                <dd className="tabular-nums">
                  {money(order.deliveryCents, order.currency, locale)}
                </dd>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-3 text-lg font-bold">
              <dt>{text("vendeur/total")}</dt>
              <dd className="tabular-nums">
                {money(order.totalCents || order.subtotalCents, order.currency, locale)}
              </dd>
            </div>
          </dl>
          {(order.paymentStatus === "PAID" || !note || status === "READY") && (
            <div className="border-t border-line px-5 py-4">
              <PaymentLabel order={order} />
            </div>
          )}
        </section>

        <div className="space-y-6">
          {order.note && (
            <section className="rounded-xl bg-amber-500/12 p-5">
              <h2 className={cardTitle}>{text("vendeur/consigne")}</h2>
              <p className="mt-1.5 text-[15px]">{order.note}</p>
            </section>
          )}
          <section className={`${card} p-5 text-[15px]`}>
            <h2 className={cardTitle}>{text("fournisseur/client")}</h2>
            <p className="mt-2 font-medium">{customer.fullName}</p>
            {customer.phone && (
              <a
                href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`}
                className="mt-1 inline-block tabular-nums underline underline-offset-4"
              >
                {customer.phone}
              </a>
            )}
            {customer.email && <p className="mt-1 break-all text-muted">{customer.email}</p>}
          </section>
          <section className={`${card} p-5 text-[15px]`}>
            <h2 className={cardTitle}>{text("vendeur/remise")}</h2>
            <p className="mt-2 text-muted">
              {customer.address ? text("vendeur/remise-livraison") : text("vendeur/remise-retrait")}
            </p>
            <p className="mt-2">
              {[customer.address, customer.city ?? order.city, customer.country]
                .filter(Boolean)
                .join(", ")}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
