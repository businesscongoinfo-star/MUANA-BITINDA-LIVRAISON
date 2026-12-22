import {
  formatDate,
  formatMoney,
  listDeliveryRequests,
  REQUEST_STATUS_LABELS,
  type DeliveryRequest,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { DecisionForm } from "./decision-form";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;
export const metadata = { title: "Demandes de livraison" };

const REQUEST_STYLES: Record<string, string> = {
  PENDING: "bg-surface-2 text-muted ring-slate-200",
  REVIEWING: "bg-blue-500/15 text-blue-300 ring-blue-200",
  QUOTED: "bg-amber-500/15 text-amber-300 ring-amber-200",
  ACCEPTED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  REJECTED: "bg-rose-500/15 text-rose-300 ring-rose-200",
  COMPLETED: "bg-violet-50 text-violet-700 ring-violet-200",
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * File des demandes de livraison.
 *
 * Une demande n'est **pas** une expédition : le client décrit, l'agence chiffre,
 * puis crée le colis si le devis est accepté. Le tarif n'est donc jamais déduit
 * d'un barème ici ; il est saisi avec sa devise.
 *
 * Réservé aux profils qui gèrent les clients (`customers.manage`). L'API
 * revérifie la permission sur chaque appel.
 */
export default async function AdminDeliveryRequests({
  searchParams,
}: PageProps<"/admin/delivery-requests">) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const search = first(params.search) ?? "";

  const session = await readSession();

  let requests: DeliveryRequest[] | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    requests = await listDeliveryRequests({ status, search }, session);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!requests) {
    return (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Demandes de livraison
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("delivery-requests/demandes-deposees-par-les-clients-depuis-leur")}
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const counts = requests.reduce<Record<string, number>>((acc, request) => {
    acc[request.status] = (acc[request.status] ?? 0) + 1;
    return acc;
  }, {});
  const waiting = requests.filter((request) =>
    ["PENDING", "REVIEWING"].includes(request.status),
  ).length;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Demandes de livraison
          </h1>
          <p className="mt-1 text-sm text-muted">
            {requests.length} demande{requests.length > 1 ? "s" : ""} ·{" "}
            {waiting} sans réponse
          </p>
        </div>
        <form action="/admin/delivery-requests" className="flex flex-wrap gap-2">
          <select
            name="status"
            defaultValue={status}
            className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand"
          >
            <option value="">{text("delivery-requests/tous-les-statuts")}</option>
            {Object.entries(REQUEST_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            name="search"
            defaultValue={search}
            placeholder={text("delivery-requests/rechercher-client-destinataire-conten")}
            className="h-10 w-full min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 sm:w-56 sm:flex-none"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-dark"
          >
            Filtrer
          </button>
        </form>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {Object.entries(counts).map(([value, count]) => (
          <span
            key={value}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${
              REQUEST_STYLES[value] ?? ""
            }`}
          >
            {REQUEST_STATUS_LABELS[value as DeliveryRequest["status"]] ?? value}
            <span className="font-mono">{count}</span>
          </span>
        ))}
      </div>

      {requests.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
          {text("delivery-requests/aucune-demande-ne-correspond-a-ce-filtre")}
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {requests.map((request) => (
            <li
              key={request.id}
              className="rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${
                        REQUEST_STYLES[request.status] ?? ""
                      }`}
                    >
                      {REQUEST_STATUS_LABELS[request.status] ?? request.status}
                    </span>
                    <span className="text-[11px] text-muted">
                      {formatDate(request.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium">
                    {request.description}
                    {request.quantity > 1 ? ` · ${request.quantity} colis` : ""}
                    {request.weightKg ? ` · ${request.weightKg} kg` : ""}
                  </p>
                  <p className="text-xs text-muted">
                    Client :{" "}
                    {request.customer
                      ? `${request.customer.fullName} (${request.customer.phone}${request.customer.city ? `, ${request.customer.city}` : ""})`
                      : "fiche indisponible"}
                  </p>
                  <p className="text-xs text-muted">
                    Destinataire : {request.recipientName} (
                    {request.recipientPhone})
                    {request.recipientCity ? ` — ${request.recipientCity}` : ""}
                    {request.recipientAddress ? `, ${request.recipientAddress}` : ""}
                  </p>
                  {request.pickupRequested && (
                    <p className="text-xs text-muted">
                      Collecte :{" "}
                      {[request.pickupAddress, request.pickupCity]
                        .filter(Boolean)
                        .join(", ") || text("delivery-requests/adresse-non-precisee")}
                      {request.preferredDate ? ` · ${request.preferredDate}` : ""}
                    </p>
                  )}
                  {request.notes && (
                    <p className="mt-1 text-xs italic text-muted">
                      « {request.notes} »
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <p className="text-[11px] uppercase tracking-wider text-muted">
                    Devis
                  </p>
                  <p className="text-sm font-semibold">
                    {request.quotedPrice
                      ? formatMoney(
                          request.quotedPrice,
                          (request.quotedCurrency ?? "XAF") as never,
                        )
                      : "—"}
                  </p>
                </div>
              </div>

              <DecisionForm request={request} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
