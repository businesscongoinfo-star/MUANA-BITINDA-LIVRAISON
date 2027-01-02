import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { listVendorOrders, vendorInvoiceUrl } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { effectiveStatus } from "@/lib/vendor-sales";
import { loadVendor } from "../data";
import { day, money } from "../format";
import { Notice, PageHeader, StatusPill } from "../ui";

export const instant = false;
export async function generateMetadata() {
  const text = adminText(await currentLocale());
  return { title: text("fournisseur/factures-meta") };
}

/**
 * Factures de la boutique.
 *
 * Chaque commande a sa facture PDF, numérotée à partir de sa référence
 * (`FAC-2026-000042`). Cet écran sert à archiver : on trie par date, on
 * télécharge ce dont on a besoin, sans ouvrir chaque commande.
 */
export default async function VendorInvoicesPage() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const context = await loadVendor();
  if (!context) {
    return (
      <Notice>{text("fournisseur/factures-guard")}</Notice>
    );
  }

  const session = await readSession();
  const orders = await listVendorOrders(session).catch(() => []);
  // Une commande annulée n'est pas un montant facturé, et deux devises ne
  // s'additionnent pas.
  const currency = context.vendor.currency;
  const total = orders
    .filter((order) => order.currency === currency && effectiveStatus(order) !== "CANCELLED")
    .reduce((sum, order) => sum + order.subtotalCents, 0);

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/factures-titre")}
        description={text("fournisseur/factures-desc")}
        action={<PrintLink href="/fournisseur/rapport/factures">{text("impression/imprimer")}</PrintLink>}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("fournisseur/factures-titre")}</p>
          <p className="text-lg font-semibold text-foreground">{orders.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("fournisseur/montant-facture")}</p>
          <p className="text-lg font-semibold text-foreground">{money(total, currency, locale)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("fournisseur/emises-par")}</p>
          <p className="truncate text-[15px] font-semibold text-foreground">{context.vendor.name}</p>
        </div>
      </div>

      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[13px] text-muted">{text("fournisseur/aucune-facture")}</p>
      ) : (
        <ul className="rounded-xl border border-line bg-surface">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2.5 last:border-b-0"
            >
              <span className="font-mono text-sm font-semibold text-foreground">
                FAC-{order.reference.replace(/^CMD-?/i, "")}
              </span>
              <StatusPill status={effectiveStatus(order)} />
              <span className="min-w-0 truncate text-[13px] text-muted">{order.customerName}</span>
              <span className="text-[13px] text-muted">{day(order.createdAt, locale)}</span>
              <span className="ml-auto text-sm font-semibold text-foreground">
                {money(order.subtotalCents, order.currency, locale)}
              </span>
              <a
                href={vendorInvoiceUrl(order.id)}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-line px-2.5 py-1.5 text-[13px] font-medium hover:border-brand/40"
              >{text("fournisseur/voir")}</a>
              <a
                href={vendorInvoiceUrl(order.id, true)}
                className="rounded-lg bg-brand px-2.5 py-1.5 text-[13px] font-semibold hover:bg-brand-dark"
              >{text("fournisseur/facture-telecharger")}</a>
              <Link
                href={`/fournisseur/commandes/${order.id}`}
                className="text-[13px] font-medium text-brand hover:underline"
              >{text("fournisseur/commande-lien")}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
