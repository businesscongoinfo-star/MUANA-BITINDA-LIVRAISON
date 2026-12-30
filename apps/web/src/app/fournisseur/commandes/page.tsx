import { listVendorOrders } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { OrdersClient } from "../orders-client";
import { Notice, PageHeader } from "../ui";

export const instant = false;
export const metadata = { title: "Commandes — ma boutique" };

export default async function VendorOrdersPage() {
  const text = adminText(await currentLocale());
  const context = await loadVendor();
  if (!context) return <Notice>{text("vendeur/sans-boutique")}</Notice>;

  const { status, reviewNote } = context.vendor;
  if (status !== "ACTIVE") {
    return (
      <>
        <PageHeader title={text("fournisseur/nav-commandes")} />
        <Notice tone={status === "SUSPENDED" ? "danger" : "warn"}>
          {status === "SUSPENDED"
            ? `${text("vendeur/suspendue")} ${reviewNote ?? ""}`
            : text("vendeur/commandes-attente")}
        </Notice>
      </>
    );
  }

  const orders = await listVendorOrders(await readSession()).catch(() => null);
  // Une panne n'est pas « aucune commande » : le vendeur attendrait pour rien.
  if (orders === null) return <Notice tone="danger">{text("vendeur/erreur-chargement")}</Notice>;
  return <OrdersClient orders={orders} readOnly={!context.can.orders} />;
}
