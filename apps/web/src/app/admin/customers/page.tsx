import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { getCountry } from "@mb/shared";
import { listCustomerDuplicates, listCustomers } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { CustomerForm } from "./customer-form";
import { DuplicateGroups } from "./duplicate-groups";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function AdminCustomers({
  searchParams,
}: PageProps<"/admin/customers">) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const search = first(params.search) ?? "";
  const type = first(params.type) ?? "";

  const session = await readSession();

  let result: Awaited<ReturnType<typeof listCustomers>> | null = null;
  let duplicates: Awaited<ReturnType<typeof listCustomerDuplicates>> = [];
  let problem: AdminApiProblem | null = null;

  try {
    [result, duplicates] = await Promise.all([
      listCustomers({ search, type, pageSize: 100 }, session),
      // Un échec ici ne doit pas masquer le carnet : le bandeau est un confort,
      // pas le contenu de la page.
      listCustomerDuplicates(session).catch(() => []),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!result) {
    return (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Clients
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("customers/fichier-clients-expediteurs-et-destinataires")}
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const missingCountry = result.data.filter((customer) => !customer.country).length;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Clients
          </h1>
          <p className="mt-1 text-sm text-muted">
            {result.meta.total} client{result.meta.total > 1 ? "s" : ""}{" "}
            enregistré{result.meta.total > 1 ? "s" : ""}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        <PrintLink href="/admin/rapport/clients" params={{ search, type }}>
          {text("impression/imprimer")}
        </PrintLink>
        <form action="/admin/customers" className="flex flex-1 gap-2">
          <input
            name="search"
            defaultValue={search}
            placeholder={text("customers/nom-telephone-email")}
            className="h-10 w-full min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 sm:w-56 sm:flex-none"
          />
          {type && <input type="hidden" name="type" value={type} />}
          <button
            type="submit"
            className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-dark"
          >
            Chercher
          </button>
        </form>
        </div>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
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
                  ? "bg-brand"
                  : "border border-line bg-surface text-muted hover:border-brand"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      {/*
        Les fiches créées avant l'ajout du pays n'en ont pas. On le signale
        plutôt que de laisser des trous silencieux : c'est cette information
        qui déterminera la langue des avis et l'indicatif téléphonique.
      */}
      {missingCountry > 0 && (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-200">
          {missingCountry} fiche{missingCountry > 1 ? "s" : ""} sans pays : ouvrez-la
          pour le renseigner (langue des avis et indicatif téléphonique en
          dépendent).
        </p>
      )}

      {/* Deux dossiers pour une même personne : colis éparpillés, historique
          faux. On le signale et on propose la fusion. */}
      {search === "" && <DuplicateGroups groups={duplicates} />}

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.5fr_0.9fr]">
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">{text("fournisseur/client")}</th>
                <th className="hidden px-3 py-2.5 font-medium sm:table-cell">
                  Ville
                </th>
                <th className="hidden px-3 py-2.5 font-medium lg:table-cell">
                  Pays
                </th>
                <th className="hidden px-3 py-2.5 font-medium md:table-cell">
                  {text("customers/expedies")}
                </th>
                <th className="hidden px-3 py-2.5 font-medium md:table-cell">
                  {text("customers/recus")}
                </th>
                <th className="px-3 py-2.5 font-medium">{text("boutique/statut")}</th>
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
                  <td className="hidden px-3 py-3 text-xs sm:table-cell">
                    {customer.city ?? "—"}
                  </td>
                  <td className="hidden px-3 py-3 text-xs lg:table-cell">
                    {customer.country
                      ? (getCountry(customer.country)?.name ?? customer.country)
                      : "—"}
                  </td>
                  <td className="hidden px-3 py-3 text-xs tabular-nums md:table-cell">
                    {customer.counts?.sent ?? 0}
                  </td>
                  <td className="hidden px-3 py-3 text-xs tabular-nums md:table-cell">
                    {customer.counts?.received ?? 0}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[13px] font-medium ${
                        customer.isActive
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-surface-2 text-muted"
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
              {text("customers/aucun-client-ne-correspond")}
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
