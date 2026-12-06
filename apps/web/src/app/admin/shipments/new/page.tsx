import Link from "next/link";
import { ShipmentForm } from "./form";
import { listAgencies, listCouriers, listCustomers } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export const instant = false;

export default async function NewShipmentPage() {
  const session = await readSession();
  const [customers, agencies, couriers] = await Promise.all([
    listCustomers({ pageSize: 100 }, session),
    listAgencies({ pageSize: 100 }, session),
    listCouriers(session),
  ]);

  return (
    <>
      <Link
        href="/admin/shipments"
        className="text-sm text-muted transition-colors hover:text-foreground"
      >
        ← Expéditions
      </Link>

      <div className="mt-3">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Nouvelle expédition
        </h1>
        <p className="mt-1 text-sm text-muted">
          Enregistrez un colis : le statut démarre à « Enregistrée ».
        </p>
      </div>

      {customers.data.length < 2 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line bg-surface p-8 text-center">
          <p className="text-sm font-medium">
            Il faut au moins deux clients pour créer une expédition.
          </p>
          <Link
            href="/admin/customers"
            className="mt-3 inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white"
          >
            Ajouter un client
          </Link>
        </div>
      ) : (
        <div className="mt-5">
          <ShipmentForm
            customers={customers.data}
            agencies={agencies.data}
            couriers={couriers}
          />
        </div>
      )}
    </>
  );
}
