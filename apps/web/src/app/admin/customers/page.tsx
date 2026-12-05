import Link from "next/link";
import { listCustomers } from "@/lib/api";
import { CustomerForm } from "./customer-form";

export const instant = false;

export default async function AdminCustomers({
  searchParams,
}: PageProps<"/admin/customers">) {
  const params = await searchParams;
  const search = first(params.search) ?? "";
  const type = first(params.type) ?? "";

  const result = await listCustomers({ search, type, pageSize: 100 });

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
          <p className="mt-1 text-sm text-muted">
            {result.meta.total} client{result.meta.total > 1 ? "s" : ""}{" "}
            enregistré{result.meta.total > 1 ? "s" : ""}.
          </p>
        </div>
        <form action="/admin/customers" className="flex gap-2">
          <input
            name="search"
            defaultValue={search}
            placeholder="Nom, téléphone, email…"
            className="h-10 w-56 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          {type && <input type="hidden" name="type" value={type} />}
          <button
            type="submit"
            className="h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Chercher
          </button>
        </form>
      </div>

      <div className="mt-4 flex gap-2">
        {[
          { value: "", label: "Tous" },
          { value: "INDIVIDUAL", label: "Particuliers" },
          { value: "COMPANY", label: "Entreprises" },
        ].map((filter) => {
          const query = new URLSearchParams();
          if (filter.value) query.set("type", filter.value);
          if (search) query.set("search", search);
          return (
            <Link
              key={filter.value || "all"}
              href={`/admin/customers${query.size ? `?${query}` : ""}`}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                type === filter.value
                  ? "bg-brand text-white"
                  : "border border-line bg-surface text-muted hover:border-brand"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.5fr_0.9fr]">
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Client</th>
                <th className="px-3 py-2.5 font-medium">Ville</th>
                <th className="px-3 py-2.5 font-medium">Expédiés</th>
                <th className="px-3 py-2.5 font-medium">Reçus</th>
                <th className="px-3 py-2.5 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.data.map((customer) => (
                <tr key={customer.id} className="hover:bg-black/[0.015]">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {customer.fullName}
                    </Link>
                    <p className="text-xs text-muted">{customer.phone}</p>
                  </td>
                  <td className="px-3 py-3 text-xs">{customer.city ?? "—"}</td>
                  <td className="px-3 py-3 text-xs tabular-nums">
                    {customer.counts?.sent ?? 0}
                  </td>
                  <td className="px-3 py-3 text-xs tabular-nums">
                    {customer.counts?.received ?? 0}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        customer.isActive
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {customer.isActive ? "Actif" : "Inactif"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.data.length === 0 && (
            <p className="p-8 text-center text-sm text-muted">
              Aucun client ne correspond.
            </p>
          )}
        </div>

        <CustomerForm />
      </div>
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
