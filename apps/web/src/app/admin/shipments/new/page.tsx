import Link from "next/link";
import { ShipmentForm } from "./form";
import { listAgencies, listCouriers, listCustomers } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";

export const instant = false;

export default async function NewShipmentPage() {
  const session = await readSession();

  let customers: Awaited<ReturnType<typeof listCustomers>> | null = null;
  let agencies: Awaited<ReturnType<typeof listAgencies>> | null = null;
  let couriers: Awaited<ReturnType<typeof listCouriers>> | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    [customers, agencies, couriers] = await Promise.all([
      listCustomers({ pageSize: 100 }, session),
      listAgencies({ pageSize: 100 }, session),
      listCouriers(session),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!customers || !agencies || !couriers) {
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
            Le formulaire a besoin de la liste des clients et des agences.
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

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

      <div className="mt-5">
        <ShipmentForm
          customers={customers.data}
          agencies={agencies.data}
          couriers={couriers}
        />
      </div>
    </>
  );
}
