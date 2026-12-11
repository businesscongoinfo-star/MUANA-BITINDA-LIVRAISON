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
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const session = await readSession();
  const orders = await listVendorOrders(session).catch(() => []);
  return <OrdersClient orders={orders} />;
}
