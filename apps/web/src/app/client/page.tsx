import Link from "next/link";
import { DemoBanner, SiteFooter, SiteHeader } from "@/components/site-chrome";
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import {
  ApiError,
  findCustomerByPhone,
  formatDate,
  formatMoney,
  listCustomers,
  listShipments,
  type Customer,
  type Shipment,
} from "@/lib/api";

export const instant = false;

export default async function ClientSpace({
  searchParams,
}: PageProps<"/client">) {
  const params = await searchParams;
  const tel = (first(params.tel) ?? "").trim();

  let customer: Customer | null = null;
  let shipments: Shipment[] = [];
  let error: string | null = null;
  let demo = false;
  let knownPhones: string[] = [];

  try {
    if (tel) {
      customer = await findCustomerByPhone(tel);
      if (!customer) {
        error = `Aucun client ne correspond au numéro « ${tel} ».`;
      }
    } else {
      const list = await listCustomers({ pageSize: 6 });
      demo = Boolean(list.demo);
      knownPhones = list.data.map((item) => item.phone);
    }

    if (customer) {
      const result = await listShipments({
        customerId: customer.id,
        pageSize: 50,
      });
      demo = Boolean(result.demo);
      shipments = result.data;
    }
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `Le service est indisponible (${cause.status}).`
        : "Impossible de joindre le service.";
  }

  const active = shipments.filter(
    (s) => !["DELIVERED", "RETURNED", "CANCELLED"].includes(s.status),
  );
  const done = shipments.filter((s) =>
    ["DELIVERED", "RETURNED"].includes(s.status),
  );
  const totalSpent = shipments
    .filter((s) => s.status !== "CANCELLED")
    .reduce((sum, s) => sum + (s.price ?? 0), 0);

  return (
    <>
      <SiteHeader active="client" />
      {demo && <DemoBanner scope="Essayez avec +243 810 000 021." />}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Espace client
          </h1>
          <p className="mt-1 text-sm text-muted">
            Retrouvez tous vos colis avec le numéro de téléphone utilisé au
            dépôt.
          </p>

          <form
            action="/client"
            className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <input
              name="tel"
              defaultValue={tel}
              required
              placeholder="+243 810 000 021"
              autoComplete="tel"
              className="h-12 flex-1 rounded-xl border border-line bg-surface px-4 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
            />
            <button
              type="submit"
              className="h-12 rounded-xl bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
            >
              Voir mes colis
            </button>
          </form>

          {!tel && knownPhones.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Numéros de démonstration :</span>
              {knownPhones.map((phone) => (
                <Link
                  key={phone}
                  href={`/client?tel=${encodeURIComponent(phone)}`}
                  className="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] hover:border-brand hover:text-brand-dark"
                >
                  {phone}
                </Link>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="rise mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
            <p className="mt-1 text-xs text-rose-700">
              Vérifiez le numéro ou contactez votre agence de dépôt.
            </p>
          </div>
        )}

        {customer && (
          <div className="rise mt-6 space-y-5">
            <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-6">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted">
                  Compte client
                </p>
                <p className="text-lg font-semibold">{customer.fullName}</p>
                <p className="text-sm text-muted">
                  {customer.phone}
                  {customer.city ? ` · ${customer.city}` : ""}
                </p>
              </div>
              <div className="flex justify-between gap-6 text-center sm:justify-start">
                <div>
                  <p className="text-xl font-semibold tabular-nums">
                    {shipments.length}
                  </p>
                  <p className="text-[11px] uppercase tracking-wide text-muted">
                    Colis
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold tabular-nums">
                    {active.length}
                  </p>
                  <p className="text-[11px] uppercase tracking-wide text-muted">
                    En cours
                  </p>
                </div>
                <div>
                  <p className="text-xl font-semibold tabular-nums">
                    {formatMoney(totalSpent)}
                  </p>
                  <p className="text-[11px] uppercase tracking-wide text-muted">
                    Total
                  </p>
                </div>
              </div>
            </section>

            {active.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold">
                  Colis en cours ({active.length})
                </h2>
                <div className="mt-3 space-y-3">
                  {active.map((shipment) => (
                    <ClientCard key={shipment.id} shipment={shipment} />
                  ))}
                </div>
              </section>
            )}

            {done.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold">
                  Historique ({done.length})
                </h2>
                <div className="mt-3 space-y-3">
                  {done.map((shipment) => (
                    <ClientCard key={shipment.id} shipment={shipment} />
                  ))}
                </div>
              </section>
            )}

            {shipments.length === 0 && (
              <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
                Aucune expédition rattachée à ce numéro.
              </div>
            )}
          </div>
        )}
      </main>

      <SiteFooter />
    </>
  );
}

function ClientCard({ shipment }: { shipment: Shipment }) {
  const role =
    shipment.sender.phone === shipment.recipient.phone
      ? "—"
      : shipment.sender.fullName;

  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold">
              {shipment.trackingNumber}
            </span>
            <PriorityBadge priority={shipment.priority} />
          </div>
          <p className="mt-1 text-sm">{shipment.description ?? "—"}</p>
          <p className="text-xs text-muted">
            {shipment.originAgency?.city ?? "—"} →{" "}
            {shipment.destinationAgency?.city ?? "—"} · déposé le{" "}
            {formatDate(shipment.createdAt)}
          </p>
        </div>
        <div className="text-right">
          <StatusBadge status={shipment.status} />
          <p className="mt-1 text-sm font-medium">
            {formatMoney(shipment.price, shipment.currency)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-xs">
        <span className="text-muted">
          Expéditeur : <span className="text-foreground">{role}</span>
        </span>
        <span className="text-muted">
          Destinataire :{" "}
          <span className="text-foreground">{shipment.recipient.fullName}</span>
        </span>
        <div className="ml-auto flex gap-2">
          <Link
            href={`/suivi?numero=${shipment.trackingNumber}`}
            className="rounded-lg border border-line px-3 py-1.5 font-medium hover:border-brand hover:text-brand-dark"
          >
            Suivre
          </Link>
          <Link
            href={`/client/recu/${shipment.id}`}
            className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark"
          >
            Reçu
          </Link>
        </div>
      </div>
    </div>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
