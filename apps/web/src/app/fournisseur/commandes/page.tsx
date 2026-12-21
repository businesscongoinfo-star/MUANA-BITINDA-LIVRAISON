import { listVendorOrders } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { OrdersClient } from "../orders-client";

export const instant = false;
export const metadata = { title: "Commandes — ma boutique" };

export default async function VendorOrdersPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[12px] text-amber-200">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const session = await readSession();
  const orders = await listVendorOrders(session).catch(() => []);
  // Un compte sans droit « commandes » ne peut pas faire avancer une
  // préparation : on le lui dit, plutôt que de lui montrer des boutons qui
  // renverront une erreur.
  if (!context.can.orders) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          Votre accès ne permet pas de valider les commandes. Demandez le droit « Commandes »
          au propriétaire de la boutique.
        </p>
        <OrdersClient orders={orders} readOnly />
      </div>
    );
  }
  return <OrdersClient orders={orders} />;
}
