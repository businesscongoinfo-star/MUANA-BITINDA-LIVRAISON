import Link from "next/link";
import { ShipmentForm } from "./form";
import {
  getProfile,
  listAgencies,
  listCouriers,
  listCustomers,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function NewShipmentPage() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let customers: Awaited<ReturnType<typeof listCustomers>> | null = null;
  let agencies: Awaited<ReturnType<typeof listAgencies>> | null = null;
  let couriers: Awaited<ReturnType<typeof listCouriers>> | null = null;
  let problem: AdminApiProblem | null = null;
  // Service de l'agent : son agence pré-remplit le bureau de départ, pour que
  // le colis entre dans le périmètre de ses collègues sans qu'il y pense.
  let ownAgencyId: string | null = null;

  try {
    const [customerPage, agencyPage, courierList, profile] = await Promise.all([
      listCustomers({ pageSize: 100 }, session),
      listAgencies({ pageSize: 100 }, session),
      listCouriers(session),
      getProfile(session).catch(() => null),
    ]);
    customers = customerPage;
    agencies = agencyPage;
    couriers = courierList;
    ownAgencyId = profile?.agencyId ?? null;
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
          {text("shipments-new/expeditions")}
        </Link>
        <div className="mt-3">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("shipments-new/nouvelle-expedition")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("shipments-new/le-formulaire-a-besoin-de-la-liste-des-clients")} des agences.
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
        {text("shipments-new/expeditions")}
      </Link>

      <div className="mt-3">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("shipments-new/nouvelle-expedition")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {text("shipments-new/enregistrez-un-colis-le-statut-demarre-a-enreg")}
        </p>
      </div>

      <div className="mt-5">
        <ShipmentForm
          customers={customers.data}
          agencies={agencies.data}
          couriers={couriers}
          ownAgencyId={ownAgencyId}
        />
      </div>
    </>
  );
}
