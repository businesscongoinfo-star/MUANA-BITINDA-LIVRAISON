import { listVendorClients } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { money } from "../format";
import { PageHeader } from "../ui";

export const instant = false;
export const metadata = { title: "Clients — ma boutique" };

/**
 * Clients de la boutique.
 *
 * Un client n'est pas une fiche séparée : c'est quelqu'un qui a commandé, avec
 * son historique cumulé. On peut l'appeler d'un geste depuis cette liste.
 */
export default async function VendorClientsPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const session = await readSession();
  const clients = await listVendorClients(session).catch(() => []);
  const currency = clients[0]?.currency ?? context.vendor.currency;
  const total = clients.reduce((sum, client) => sum + client.spentCents, 0);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Clients"
        description="Les personnes qui ont commandé chez vous, regroupées par téléphone."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">Clients</p>
          <p className="text-lg font-semibold text-slate-900">{clients.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">Chiffre d&apos;affaires</p>
          <p className="text-lg font-semibold text-slate-900">{money(total, currency)}</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <p className="text-[10px] uppercase tracking-wide text-muted">Commandes</p>
          <p className="text-lg font-semibold text-slate-900">
            {clients.reduce((sum, client) => sum + client.orders, 0)}
          </p>
        </div>
      </div>

      {clients.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-[11px] text-muted">
          Aucun client pour le moment : ils apparaîtront ici dès la première commande.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[560px] text-left text-[12px]">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Client</th>
                <th className="px-3 py-2 font-medium">Ville</th>
                <th className="px-3 py-2 font-medium text-right">Commandes</th>
                <th className="px-3 py-2 font-medium text-right">Total</th>
                <th className="px-3 py-2 font-medium">Dernière</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {clients.map((client) => (
                <tr key={client.key} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <p className="font-medium text-slate-900">{client.fullName}</p>
                    <a
                      href={`tel:${client.phone.replace(/\s/g, "")}`}
                      className="text-[11px] font-medium text-brand hover:underline"
                    >
                      {client.phone}
                    </a>
                    {client.email && <p className="text-[10px] text-muted">{client.email}</p>}
                  </td>
                  <td className="px-3 py-2 text-muted">{client.city ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{client.orders}</td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {money(client.spentCents, client.currency)}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-muted">
                    <span className="font-mono">{client.lastReference}</span>
                    <br />
                    {new Date(client.lastOrderAt).toLocaleDateString("fr-FR")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-muted">
        Les coordonnées affichées sont celles données lors de la commande : elles
        servent à préparer le retrait, pas à démarcher.
      </p>
    </div>
  );
}
