import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDate,
  formatMoney,
  getCustomer,
  listShipments,
  type Shipment,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";

import { CustomerEditForm } from "./edit-form";
import { CustomerDanger } from "./customer-danger";

export const instant = false;

export default async function CustomerDetail({
  params,
}: PageProps<"/admin/customers/[id]">) {
  const { id } = await params;
  const session = await readSession();

  let customer: Awaited<ReturnType<typeof getCustomer>> | null = null;
  let shipments: Awaited<ReturnType<typeof listShipments>> | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    customer = await getCustomer(id, session);
    if (customer) {
      shipments = await listShipments(
        { customerId: id, pageSize: 50 },
        session,
      ).catch(() => null);
    }
  } catch (cause) {
    // Une panne d'API n'est pas un client inexistant : afficher la cause
    // plutôt qu'une 404 trompeuse.
    problem = await describeApiProblem(cause);
  }

  if (!customer) {
    if (!problem) notFound();

    return (
      <>
        <Link
          href="/admin/customers"
          className="text-sm text-muted hover:text-foreground"
        >
          ← Clients
        </Link>
        <ApiErrorPanel problem={problem} />
      </>
    );
  }

  const sent = (shipments?.data ?? []).filter((s) => s.sender.id === id);
  const received = (shipments?.data ?? []).filter((s) => s.recipient.id === id);

  return (
    <>
      <Link
        href="/admin/customers"
        className="text-sm text-muted hover:text-foreground"
      >
        ← Clients
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {customer.fullName}
            </h1>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                customer.isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {customer.isActive ? "Actif" : "Inactif"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {customer.type === "COMPANY" ? "Entreprise" : "Particulier"} ·{" "}
            {customer.phone}
            {customer.city ? ` · ${customer.city}` : ""}
          </p>
        </div>
        <Link
          href={`/client?tel=${encodeURIComponent(customer.phone)}`}
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:border-brand"
        >
          Voir son espace client ↗
        </Link>
      </div>

      <div className="mt-5">
        <CustomerEditForm customer={customer} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Expéditions envoyées", value: sent.length },
          { label: "Colis reçus", value: received.length },
          {
            label: "Volume facturé",
            value: formatMoney(
              sent.reduce((sum, s) => sum + (s.price ?? 0), 0),
            ),
          },
          { label: "Client depuis", value: formatDate(customer.createdAt) },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-line bg-surface p-4"
          >
            <p className="text-xs text-muted">{stat.label}</p>
            <p className="mt-1 text-lg font-semibold">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <CustomerDanger customer={customer} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ShipmentList title="Expéditions envoyées" items={sent} />
        <ShipmentList title="Colis reçus" items={received} />
      </div>

      {(customer.address || customer.email || customer.notes) && (
        <section className="mt-4 rounded-xl border border-line bg-surface p-5 text-sm">
          <h2 className="text-sm font-semibold">Coordonnées</h2>
          <dl className="mt-3 space-y-2">
            {customer.email && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">Email</dt>
                <dd>{customer.email}</dd>
              </div>
            )}
            {customer.address && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">Adresse</dt>
                <dd className="text-right">{customer.address}</dd>
              </div>
            )}
            {customer.notes && (
              <div className="flex justify-between gap-3">
                <dt className="text-xs text-muted">Notes</dt>
                <dd className="text-right">{customer.notes}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
    </>
  );
}

function ShipmentList({ title, items }: { title: string; items: Shipment[] }) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-muted">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted">Aucune expédition.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((shipment) => (
            <li key={shipment.id}>
              <Link
                href={`/admin/shipments/${shipment.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-black/[0.015]"
              >
                <div>
                  <p className="font-mono text-xs font-semibold text-brand">
                    {shipment.trackingNumber}
                  </p>
                  <p className="text-xs text-muted">
                    {shipment.description ?? "—"}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge status={shipment.status} />
                  <p className="mt-1 text-[11px] text-muted">
                    {formatDate(shipment.createdAt)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
