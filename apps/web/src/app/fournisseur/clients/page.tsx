import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { adminText } from "@/lib/i18n/screens";
import { listVendorClients } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { day, money } from "../format";
import { Notice, PageHeader } from "../ui";

export const instant = false;
export const metadata = { title: "Clients — ma boutique" };

/**
 * Lien téléphonique : un numéro local saisi « 06 555 22 11 » doit être
 * composé, pas copié à la main. Les espaces ne sont pas acceptés dans un
 * `tel:`, on les retire.
 */
function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/**
 * Clients de la boutique.
 *
 * Un client n'est pas une fiche séparée : c'est quelqu'un qui a commandé, avec
 * son historique cumulé. On peut l'appeler d'un geste depuis cette liste.
 */
export default async function VendorClientsPage() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const context = await loadVendor();
  if (!context) {
    return (
      <Notice>{text("vendeur/sans-boutique")}</Notice>
    );
  }

  const session = await readSession();
  const clients = await listVendorClients(session).catch(() => []);
  const currency = clients[0]?.currency ?? context.vendor.currency;
  const total = clients.reduce((sum, client) => sum + client.spentCents, 0);

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/nav-clients")}
        description={text("vendeur/clients-texte")}
        action={<PrintLink href="/fournisseur/rapport/clients">{text("impression/imprimer")}</PrintLink>}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("fournisseur/nav-clients")}</p>
          <p className="text-lg font-semibold text-foreground">{clients.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("vendeur/clients-ca")}</p>
          <p className="text-lg font-semibold text-foreground">{money(total, currency, locale)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="text-xs text-muted">{text("fournisseur/nav-commandes")}</p>
          <p className="text-lg font-semibold text-foreground">
            {clients.reduce((sum, client) => sum + client.orders, 0)}
          </p>
        </div>
      </div>

      {clients.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[13px] text-muted">
          {text("fournisseur/aucun-client")}
        </p>
      ) : (
        <>
        {/* Téléphone : une carte par client, sans tableau à faire défiler. */}
        <ul className="space-y-2 md:hidden">
          {clients.map((client) => (
            <li key={client.key} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{client.fullName}</p>
                  <a href={phoneHref(client.phone)} className="text-[13px] font-medium text-brand hover:underline">
                    {client.phone}
                  </a>
                </div>
                <p className="shrink-0 text-sm font-semibold">{money(client.spentCents, client.currency, locale)}</p>
              </div>
              <p className="mt-1 text-xs text-muted">
                {[
                  client.city,
                  text("fournisseur/client-commandes").replace("{count}", String(client.orders)),
                  day(client.lastOrderAt, locale),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">{text("fournisseur/client")}</th>
                <th className="px-3 py-2 font-medium">{text("settings/ville")}</th>
                <th className="px-3 py-2 font-medium text-right">{text("fournisseur/nav-commandes")}</th>
                <th className="px-3 py-2 font-medium text-right">{text("comm/total")}</th>
                <th className="px-3 py-2 font-medium">{text("vendeur/clients-derniere")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {clients.map((client) => (
                <tr key={client.key} className="hover:bg-surface-2">
                  <td className="px-3 py-2">
                    <p className="font-medium text-foreground">{client.fullName}</p>
                    <a
                      href={phoneHref(client.phone)}
                      className="text-[13px] font-medium text-brand hover:underline"
                    >
                      {client.phone}
                    </a>
                    {client.email && <p className="text-xs text-muted">{client.email}</p>}
                  </td>
                  <td className="px-3 py-2 text-muted">{client.city ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{client.orders}</td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {money(client.spentCents, client.currency, locale)}
                  </td>
                  <td className="px-3 py-2 text-[13px] text-muted">
                    <span className="font-mono">{client.lastReference}</span>
                    <br />
                    {day(client.lastOrderAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="text-xs text-muted">
        {text("vendeur/clients-note")}
      </p>
    </div>
  );
}
