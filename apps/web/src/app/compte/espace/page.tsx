import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  getClientMe,
  listClientRequests,
  listClientShipments,
  listSupportThreads,
  REQUEST_STATUS_LABELS,
  type ClientAccount,
  type DeliveryRequest,
  type Paginated,
  type Shipment,
  type SupportThread,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { CancelButton, ProfileForm, RequestForm } from "./forms";
import { LogoutButton } from "./logout-button";

export const instant = false;
export const metadata = { title: "Mon espace client" };

/** Couleur d'un statut de demande (aucune n'est une étape de colis). */
const REQUEST_STYLES: Record<string, string> = {
  PENDING: "bg-slate-100 text-slate-700 ring-slate-200",
  REVIEWING: "bg-blue-50 text-blue-700 ring-blue-200",
  QUOTED: "bg-amber-50 text-amber-800 ring-amber-200",
  ACCEPTED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  COMPLETED: "bg-violet-50 text-violet-700 ring-violet-200",
};

/**
 * Tableau de bord du client connecté.
 *
 * Trois blocs, dans l'ordre où le client en a besoin :
 *  - ses colis (lus bornés à sa fiche par l'API : `GET /client/shipments`) ;
 *  - ses demandes de livraison, avec la réponse de l'agence et son devis ;
 *  - ses coordonnées, parce que le téléphone conditionne l'accès au reçu.
 *
 * Aucune donnée d'un autre client ne peut apparaître ici : le jeton identifie
 * le titulaire, et toutes les lectures sont filtrées par son `uid`.
 */
export default async function ClientDashboard() {
  const session = await readSession();
  if (!session.token) redirect("/compte?next=/compte/espace");

  let account: ClientAccount | null = null;
  let shipments: Paginated<Shipment> | null = null;
  let requests: DeliveryRequest[] = [];
  let threads: SupportThread[] = [];
  let error: string | null = null;

  try {
    account = await getClientMe(session);
    [shipments, requests, threads] = await Promise.all([
      listClientShipments(session).catch(() => null),
      listClientRequests(session).catch(() => []),
      listSupportThreads(session).catch(() => []),
    ]);
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      redirect("/compte?next=/compte/espace");
    }
    error =
      cause instanceof ApiError
        ? cause.message
        : "Impossible de charger votre espace pour le moment.";
  }

  if (!account) {
    return (
      <>
        <SiteHeader active="client" />
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            <h1 className="text-lg font-semibold">Espace client indisponible</h1>
            <p className="mt-2 leading-relaxed">{error}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/compte"
                className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white"
              >
                Se reconnecter
              </Link>
              <Link
                href="/client"
                className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold"
              >
                Suivre un colis avec un reçu
              </Link>
            </div>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const openRequests = requests.filter((request) =>
    ["PENDING", "REVIEWING", "QUOTED"].includes(request.status),
  );

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <header className="overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-brand-dark via-brand to-emerald-800 p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-white/70">
                Espace client NATAPHIL
              </p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                Bonjour {account.fullName}
              </h1>
              <p className="mt-1 text-sm text-white/80">
                {account.email ?? "Sans e-mail"}
                {account.phone
                  ? ` · ${account.phone}`
                  : " · téléphone à renseigner"}
                {account.city ? ` · ${account.city}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/compte/espace/support"
                className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-brand-dark transition hover:bg-white/90"
              >
                Support et réclamation
              </Link>
              <Link
                href="/client"
                className="rounded-xl border border-white/30 px-3 py-2 text-xs font-medium text-white transition hover:bg-white/10"
              >
                Suivre avec un reçu
              </Link>
              <span className="text-white/80">
                <LogoutButton />
              </span>
            </div>
          </div>

          {/* Indicateurs réels : comptés sur les données lues à l'instant. */}
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Colis au total", value: shipments?.meta.total ?? 0 },
              {
                label: "En cours",
                value: (shipments?.data ?? []).filter(
                  (row) =>
                    !["DELIVERED", "CANCELLED", "RETURNED"].includes(row.status),
                ).length,
              },
              {
                label: "Demandes ouvertes",
                value: openRequests.length,
              },
              {
                label: "Conversations",
                value: threads.filter((row) => row.status !== "RESOLVED").length,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur"
              >
                <dt className="text-[10px] uppercase tracking-wide text-white/70">
                  {item.label}
                </dt>
                <dd className="text-lg font-semibold leading-tight">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </header>

        {/* Raccourcis : les quatre gestes réels d'un client. */}
        <nav className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              href: "/compte/espace/support",
              title: "Écrire au support",
              hint: "Question ou réclamation",
            },
            {
              href: "#demande",
              title: "Demander une livraison",
              hint: "Devis par l'agence",
            },
            {
              href: "/suivi",
              title: "Suivre un colis",
              hint: "Avec un numéro de reçu",
            },
            {
              href: "/aide",
              title: "Centre d'aide",
              hint: "Questions fréquentes",
            },
          ].map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="rounded-xl border border-line bg-surface px-3 py-2.5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm"
            >
              <p className="text-sm font-semibold">{action.title}</p>
              <p className="text-[11px] text-muted">{action.hint}</p>
            </Link>
          ))}
        </nav>

        {!account.phone && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            Renseignez votre téléphone ci-dessous : c’est ce numéro qui protège
            votre reçu et permet au guichet de rattacher les colis déposés à
            votre nom.
          </p>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </p>
        )}

        {/* --- Colis ------------------------------------------------------- */}
        <section className="mt-8">
          <div className="flex items-end justify-between">
            <h2 className="text-sm font-semibold">Mes colis</h2>
            <span className="text-xs text-muted">
              {shipments ? `${shipments.meta.total} colis` : "—"}
            </span>
          </div>

          <p className="mt-2 text-xs text-muted">
            Un colis abîmé, en retard ou introuvable ?{" "}
            <Link
              href="/compte/espace/support"
              className="font-medium text-brand hover:underline"
            >
              Ouvrir une réclamation
            </Link>{" "}
            — chaque dossier reçoit une référence et une réponse écrite.
          </p>

          <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
            {!shipments || shipments.data.length === 0 ? (
              <p className="p-5 text-sm text-muted">
                Aucun colis pour l’instant. Un colis déposé au guichet avec votre
                e-mail ou votre téléphone apparaîtra ici.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-black/[0.02] text-left text-[11px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">Suivi</th>
                    <th className="px-4 py-2 font-medium">Trajet</th>
                    <th className="px-4 py-2 font-medium">Statut</th>
                    <th className="px-4 py-2 text-right font-medium">Prix</th>
                    <th className="px-4 py-2 text-right font-medium">Reçu</th>
                  </tr>
                </thead>
                <tbody>
                  {shipments.data.map((shipment) => (
                    <tr key={shipment.id} className="border-t border-line">
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link
                          href={`/compte/espace/shipments/${shipment.id}`}
                          className="font-medium text-brand hover:underline"
                        >
                          {shipment.trackingNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {shipment.originCity ?? shipment.originCountry} →{" "}
                        {shipment.destinationCity ?? shipment.destinationCountry}
                        <span className="block text-[11px] text-muted">
                          {formatDate(shipment.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={shipment.status} />
                      </td>
                      <td className="px-4 py-3 text-right text-xs">
                        {formatMoney(shipment.price, shipment.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {account?.phone ? (
                          <Link
                            href={`/client/recu/${shipment.id}?tel=${encodeURIComponent(account.phone)}`}
                            className="text-xs font-medium text-brand hover:underline"
                          >
                            Ouvrir
                          </Link>
                        ) : (
                          <span className="text-[11px] text-muted">
                            téléphone requis
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* --- Demandes ---------------------------------------------------- */}
        <section className="mt-8">
          <div className="flex items-end justify-between">
            <h2 className="text-sm font-semibold">Mes demandes</h2>
            <span className="text-xs text-muted">
              {openRequests.length} en cours · {requests.length} au total
            </span>
          </div>

          <div className="mt-3 space-y-3">
            {requests.length === 0 ? (
              <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
                Aucune demande. Utilisez le formulaire ci-dessous pour en
                déposer une : l’agence revient vers vous avec un devis.
              </p>
            ) : (
              requests.map((request) => (
                <article
                  key={request.id}
                  className="rounded-xl border border-line bg-surface p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${
                        REQUEST_STYLES[request.status] ?? ""
                      }`}
                    >
                      {REQUEST_STATUS_LABELS[request.status] ?? request.status}
                    </span>
                    <span className="text-xs text-muted">
                      déposée le {formatDate(request.createdAt)}
                    </span>
                    {["PENDING", "REVIEWING"].includes(request.status) && (
                      <span className="ml-auto">
                        <CancelButton id={request.id} />
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm font-medium">
                    {request.description}
                    {request.quantity > 1 ? ` · ${request.quantity} colis` : ""}
                  </p>
                  <p className="text-xs text-muted">
                    Pour {request.recipientName} ({request.recipientPhone})
                    {request.recipientCity ? ` — ${request.recipientCity}` : ""}
                    {request.pickupRequested ? " · collecte demandée" : ""}
                  </p>

                  {request.status === "QUOTED" || request.status === "ACCEPTED" ? (
                    <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="font-semibold">
                        Devis :{" "}
                        {formatMoney(
                          request.quotedPrice,
                          (request.quotedCurrency ?? "XAF") as never,
                        )}
                      </p>
                      {request.reply && <p className="mt-1">{request.reply}</p>}
                    </div>
                  ) : request.reply ? (
                    <p className="mt-2 rounded-lg bg-black/[0.03] p-2 text-xs text-muted">
                      {request.reply}
                    </p>
                  ) : null}

                  {request.shipmentId && (
                    <p className="mt-2 text-[11px] text-muted">
                      Expédition créée par l’agence à partir de cette demande.
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </section>

        {/* --- Formulaires ------------------------------------------------- */}
        <div
          id="demande"
          className="mt-8 grid scroll-mt-20 gap-6 lg:grid-cols-[1.4fr_1fr]"
        >
          <RequestForm />
          <ProfileForm
            fullName={account.fullName}
            phone={account.phone}
            city={account.city}
            country={account.country}
            type={account.type}
          />
        </div>

        <p className="mt-8 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">
          Un prix n’est jamais affiché avant le devis de l’agence : les tarifs
          dépendent du poids réel, du trajet et du pays d’arrivée.
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
