import Link from "next/link";
import { listVendorOrders, vendorInvoiceUrl } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { loadVendor } from "../data";
import { day, money } from "../format";
import { PageHeader, StatusPill } from "../ui";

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
  const text = adminText(await currentLocale());
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[12px] text-amber-200">{text("fournisseur/factures-guard")}</p>
    );
  }

  const session = await readSession();
  const orders = await listVendorOrders(session).catch(() => []);
  const total = orders.reduce((sum, order) => sum + order.subtotalCents, 0);
  const currency = orders[0]?.currency ?? context.vendor.currency;

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/factures-titre")}
        description={text("fournisseur/factures-desc")}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">{text("fournisseur/factures-titre")}</p>
          <p className="text-lg font-semibold text-foreground">{orders.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">{text("fournisseur/montant-facture")}</p>
          <p className="text-lg font-semibold text-foreground">{money(total, currency)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">{text("fournisseur/emises-par")}</p>
          <p className="truncate text-[13px] font-semibold text-foreground">{context.vendor.name}</p>
        </div>
      </div>

      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[11px] text-muted">{text("fournisseur/aucune-facture")}</p>
      ) : (
        <ul className="rounded-xl border border-line bg-surface">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2.5 last:border-b-0"
            >
              <span className="font-mono text-[12px] font-semibold text-foreground">
                FAC-{order.reference.replace(/^CMD-?/i, "")}
              </span>
              <StatusPill status={order.status} />
              <span className="min-w-0 truncate text-[11px] text-muted">{order.customerName}</span>
              <span className="text-[11px] text-muted">{day(order.createdAt)}</span>
              <span className="ml-auto text-[12px] font-semibold text-foreground">
                {money(order.subtotalCents, order.currency)}
              </span>
              <a
                href={vendorInvoiceUrl(order.id)}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
              >{text("fournisseur/voir")}</a>
              <a
                href={vendorInvoiceUrl(order.id, true)}
                className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark"
              >{text("fournisseur/facture-telecharger")}</a>
              <Link
                href={`/fournisseur/commandes/${order.id}`}
                className="text-[11px] font-medium text-brand hover:underline"
              >{text("fournisseur/commande-lien")}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
