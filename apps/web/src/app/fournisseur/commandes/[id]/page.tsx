import { currentLocale } from "@/lib/i18n/server";
import { adminText } from "@/lib/i18n/screens";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVendorOrder } from "@/lib/api";
import { vendorInvoiceUrl } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../../data";
import { day, money } from "../../format";
import { StatusPill } from "../../ui";
import { OrderActions } from "./order-actions";

export const instant = false;

/**
 * Fiche d'une commande de la boutique.
 *
 * C'est l'écran où le vendeur prépare réellement : les articles, le client à
 * joindre, la consigne de retrait, les totaux et la facture. Le statut global
 * de la commande (côté opérateur) est rappelé, mais l'action proposée est celle
 * de la boutique : valider, préparer, prête.
 */
export default async function VendorOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const text = adminText(await currentLocale());
  const { id } = await params;
  const context = await loadVendor();
  if (!context) notFound();

  const session = await readSession();
  const order = await getVendorOrder(id, session).catch(() => null);
  if (!order) notFound();

  const total = order.totalCents || order.subtotalCents;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/fournisseur/commandes" className="text-[11px] font-medium text-brand hover:underline">
            ← Commandes
          </Link>
          <h1 className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-lg font-semibold text-foreground">
            {order.reference}
            <StatusPill status={order.status} />
          </h1>
          <p className="text-[11px] text-muted">Reçue le {day(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={vendorInvoiceUrl(order.id)} target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] font-medium hover:border-brand/40">
            Voir la facture
          </a>
          <a href={vendorInvoiceUrl(order.id, true)} className="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] font-medium hover:border-brand/40">
            Télécharger le PDF
          </a>
        </div>
      </div>

      <OrderActions id={order.id} status={order.status} readOnly={!context.can.orders} />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-line bg-surface lg:col-span-2">
          <h2 className="border-b border-line px-3 py-2.5 text-[13px] font-semibold text-foreground">
            Articles
          </h2>
          <ul className="divide-y divide-line">
            {order.lines.map((line) => (
              <li key={`${order.id}-${line.name}`} className="flex items-center gap-2.5 px-3 py-2 text-[12px]">
                {/* La photo de l'article : on prépare de vue, pas de mémoire. */}
                {line.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={line.imageUrl}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
                    ▦
                  </span>
                )}
                <span className="w-8 shrink-0 text-center text-[11px] text-muted">×{line.quantity}</span>
                <span className="min-w-0 truncate">{line.name}</span>
                <span className="ml-auto shrink-0 text-[11px] text-muted">
                  {money(line.unitPriceCents, order.currency)}
                </span>
                <span className="w-24 shrink-0 text-right font-medium">
                  {money(line.lineTotalCents, order.currency)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-line px-3 py-2.5 text-[12px]">
            <div className="flex justify-between">
              <dt className="text-muted">Sous-total</dt>
              <dd>{money(order.subtotalCents, order.currency)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{text("comm/livraison")}</dt>
              <dd>{money(order.deliveryCents, order.currency)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-1 font-semibold">
              <dt>{text("comm/total")}</dt>
              <dd>{money(total, order.currency)}</dd>
            </div>
          </dl>
        </section>

        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-3">
            <h2 className="text-[13px] font-semibold text-foreground">{text("fournisseur/client")}</h2>
            <p className="mt-1 text-[12px] font-medium">{order.customer.fullName}</p>
            {order.customer.phone && (
              <a
                href={`tel:${order.customer.phone.replace(/\s/g, "")}`}
                className="text-[12px] font-medium text-brand hover:underline"
              >
                {order.customer.phone}
              </a>
            )}
            <p className="mt-1 text-[11px] text-muted">
              {[order.customer.city, order.customer.country].filter(Boolean).join(" · ") || "—"}
            </p>
            {order.customer.address && (
              <p className="text-[11px] text-muted">{order.customer.address}</p>
            )}
            {order.customer.email && (
              <p className="mt-1 text-[11px] text-muted">{order.customer.email}</p>
            )}
            {order.note && (
              <p className="mt-2 rounded-lg bg-amber-500/15 px-2 py-1.5 text-[11px] text-amber-200">
                Consigne : {order.note}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-3 text-[11px]">
            <h2 className="text-[13px] font-semibold text-foreground">Retrait</h2>
            <p className="mt-1 text-muted">
              {order.city ? `Retrait à ${order.city}.` : "Retrait en agence."} Les frais de
              livraison sont calculés par NATAPHIL.
            </p>
            <p className="mt-1 text-muted">
              Statut côté plateforme : <span className="font-medium">{order.orderStatus}</span>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
