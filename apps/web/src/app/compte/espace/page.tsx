import { PushAlerts } from "@/components/push-alerts";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  getClientMe,
  listClientConversations,
  listClientRequests,
  listClientShipments,
  listClientShopOrders,
  listSupportThreads,
  type ClientConversation,
  type ClientShopOrder,
  type ClientAccount,
  type DeliveryRequest,
  type Paginated,
  type Shipment,
  type SupportThread,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { CancelButton, ProfileForm, RequestForm } from "./forms";
import { ClientShopConversations } from "@/components/shop-contact";
import { DeleteAccount } from "./delete-account";
import { ClaimOrderForm } from "./claim-order";
import { LogoutButton } from "./logout-button";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const instant = false;
export const metadata = { title: "Mon espace client" };

/** Couleur d'un statut de commande boutique. */
const SHOP_ORDER_STYLES: Record<string, string> = {
  NEW: "bg-surface-2 text-muted ring-slate-200",
  CONFIRMED: "bg-blue-500/15 text-blue-300 ring-blue-200",
  PREPARING: "bg-amber-500/15 text-amber-300 ring-amber-200",
  READY: "bg-violet-50 text-violet-700 ring-violet-200",
  DELIVERED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  CANCELLED: "bg-rose-500/15 text-rose-300 ring-rose-200",
};

/** Couleur d'un statut de demande (aucune n'est une étape de colis). */
const REQUEST_STYLES: Record<string, string> = {
  PENDING: "bg-surface-2 text-muted ring-slate-200",
  REVIEWING: "bg-blue-500/15 text-blue-300 ring-blue-200",
  QUOTED: "bg-amber-500/15 text-amber-300 ring-amber-200",
  ACCEPTED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  REJECTED: "bg-rose-500/15 text-rose-300 ring-rose-200",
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
  const locale = await currentLocale();
  const t = dictionary(locale).clientSpace;
  const session = await readSession();
  if (!session.token) redirect("/compte?next=/compte/espace");

  let account: ClientAccount | null = null;
  let shipments: Paginated<Shipment> | null = null;
  let requests: DeliveryRequest[] = [];
  let threads: SupportThread[] = [];
  let shopOrders: ClientShopOrder[] = [];
  let shopSpent = 0;
  let shopCurrency: string | null = null;
  let conversations: ClientConversation[] = [];
  let error: string | null = null;

  try {
    account = await getClientMe(session);
    const [shipmentPage, requestRows, threadRows, shopHistory, shopThreads] =
      await Promise.all([
        listClientShipments(session).catch(() => null),
        listClientRequests(session).catch(() => []),
        listSupportThreads(session).catch(() => []),
        // Commandes passées dans la boutique et conversations avec les
        // vendeurs : le client doit retrouver les deux ici, sans changer de
        // site. Une erreur sur l'une n'efface pas les autres.
        listClientShopOrders(session).catch(() => null),
        listClientConversations(session).catch(() => null),
      ]);
    shipments = shipmentPage;
    requests = requestRows;
    threads = threadRows;
    shopOrders = shopHistory?.data ?? [];
    shopSpent = shopHistory?.meta.spentCents ?? 0;
    shopCurrency = shopHistory?.meta.currency ?? null;
    conversations = shopThreads?.data ?? [];
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      redirect("/compte?next=/compte/espace");
    }
    error =
      cause instanceof ApiError
        ? cause.message
        : t.loadError;
  }

  if (!account) {
    return (
      <>
        <SiteHeader active="client" />
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/15 p-6 text-sm text-rose-300">
            <h1 className="text-lg font-semibold">{t.unavailable}</h1>
            <p className="mt-2 leading-relaxed">{error}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/compte"
                className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold"
              >
                {t.reconnect}
              </Link>
              <Link
                href="/client"
                className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold"
              >
                {t.trackWithReceipt}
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
        <header className="overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-[#0f2e21] via-[#123a29] to-[#0e1113] p-5 text-white sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[13px] text-white/70">
                {t.kicker}
              </p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                {t.greeting(account.fullName)}
              </h1>
              <p className="mt-1 text-sm text-white/80">
                {account.email ?? t.noEmail}
                {account.phone
                  ? ` · ${account.phone}`
                  : ` · ${t.noPhone}`}
                {account.city ? ` · ${account.city}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/compte/espace/support"
                className="rounded-xl bg-surface px-3 py-2 text-xs font-semibold text-brand-dark transition hover:bg-surface/90"
              >
                {t.support}
              </Link>
              <Link
                href="/client"
                className="rounded-xl border border-white/30 px-3 py-2 text-xs font-medium text-white transition hover:bg-surface/10"
              >
                {t.trackWithReceiptLink}
              </Link>
              <span className="text-white/80">
                <LogoutButton locale={locale} />
              </span>
            </div>
          </div>

          {/* Indicateurs réels : comptés sur les données lues à l'instant. */}
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: t.stats.total, value: shipments?.meta.total ?? 0 },
              {
                label: t.stats.open,
                value: (shipments?.data ?? []).filter(
                  (row) =>
                    !["DELIVERED", "CANCELLED", "RETURNED"].includes(row.status),
                ).length,
              },
              {
                label: t.stats.requests,
                value: openRequests.length,
              },
              {
                label: t.stats.threads,
                value: threads.filter((row) => row.status !== "RESOLVED").length,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-white/15 bg-surface/10 px-3 py-2 backdrop-blur"
              >
                <dt className="text-xs text-white/70">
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
        <nav className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[
            {
              href: "/compte/espace/messages",
              title: t.shortcuts.messages,
              hint: t.shortcuts.messagesHint,
            },
            {
              href: "#commandes-boutique",
              title: t.shortcuts.shopOrders,
              hint: t.shortcuts.shopOrdersHint,
            },
            {
              href: "/compte/espace/support",
              title: t.shortcuts.support,
              hint: t.shortcuts.supportHint,
            },
            {
              href: "#demande",
              title: t.shortcuts.request,
              hint: t.shortcuts.requestHint,
            },
            {
              href: "/suivi",
              title: t.shortcuts.track,
              hint: t.shortcuts.trackHint,
            },
            {
              href: "/aide",
              title: t.shortcuts.help,
              hint: t.shortcuts.helpHint,
            },
          ].map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="rounded-xl border border-line bg-surface px-3 py-2.5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm"
            >
              <p className="text-sm font-semibold">{action.title}</p>
              <p className="text-[13px] text-muted">{action.hint}</p>
            </Link>
          ))}
        </nav>

        {!account.phone && (
          <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/15 p-3 text-xs leading-relaxed text-amber-200">
            {t.phoneWarning}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="mt-4">
          <PushAlerts labels={dictionary(locale).push} locale={locale} intro="client" />
        </div>

        {/* --- Colis ------------------------------------------------------- */}
        <section className="mt-8">
          <div className="flex items-end justify-between">
            <h2 className="text-sm font-semibold">{t.parcels.title}</h2>
            <span className="text-xs text-muted">
              {shipments ? t.parcels.count(shipments.meta.total) : "—"}
            </span>
          </div>

          <p className="mt-2 text-xs text-muted">
            {t.parcels.issueLead}{" "}
            <Link
              href="/compte/espace/support"
              className="font-medium text-brand hover:underline"
            >
              {t.parcels.issueLink}
            </Link>{" "}
            {t.parcels.issueTail}
          </p>

          {/* Cinq colonnes ne tiennent pas sous 400 px : trajet et prix sont
              masqués sur téléphone, le numéro, le statut et le reçu restent. */}
          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
            {!shipments || shipments.data.length === 0 ? (
              <p className="p-5 text-sm text-muted">
                {t.parcels.empty}
              </p>
            ) : (
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-black/[0.02] text-left text-[13px] text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">{t.parcels.tracking}</th>
                    <th className="hidden px-4 py-2 font-medium sm:table-cell">{t.parcels.route}</th>
                    <th className="px-4 py-2 font-medium">{t.parcels.status}</th>
                    <th className="hidden px-4 py-2 text-right font-medium sm:table-cell">{t.parcels.price}</th>
                    <th className="px-4 py-2 text-right font-medium">{t.parcels.receipt}</th>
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
                      <td className="hidden px-4 py-3 text-xs sm:table-cell">
                        {shipment.originCity ?? shipment.originCountry} →{" "}
                        {shipment.destinationCity ?? shipment.destinationCountry}
                        <span className="block text-[13px] text-muted">
                          {formatDate(shipment.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={shipment.status} locale={locale} />
                      </td>
                      <td className="hidden px-4 py-3 text-right text-xs sm:table-cell">
                        {formatMoney(shipment.price, shipment.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {account?.phone ? (
                          <Link
                            href={`/client/recu/${shipment.id}?tel=${encodeURIComponent(account.phone)}`}
                            className="text-xs font-medium text-brand hover:underline"
                          >
                            {t.parcels.open}
                          </Link>
                        ) : (
                          <span className="text-[13px] text-muted">
                            {t.parcels.phoneRequired}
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
            <h2 className="text-sm font-semibold">{t.requests.title}</h2>
            <span className="text-xs text-muted">
              {t.requests.summary(openRequests.length, requests.length)}
            </span>
          </div>

          <div className="mt-3 space-y-3">
            {requests.length === 0 ? (
              <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
                {t.requests.empty}
              </p>
            ) : (
              requests.map((request) => (
                <article
                  key={request.id}
                  className="rounded-xl border border-line bg-surface p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-medium ring-1 ring-inset ${
                        REQUEST_STYLES[request.status] ?? ""
                      }`}
                    >
                      {dictionary(locale).requestStatus[request.status] ?? request.status}
                    </span>
                    <span className="text-xs text-muted">
                      {t.requests.droppedOn(formatDate(request.createdAt))}
                    </span>
                    {["PENDING", "REVIEWING"].includes(request.status) && (
                      <span className="ml-auto">
                        <CancelButton id={request.id} locale={locale} />
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm font-medium">
                    {request.description}
                    {request.quantity > 1
                      ? ` · ${t.parcels.count(request.quantity)}`
                      : ""}
                  </p>
                  <p className="text-xs text-muted">
                    {t.requests.forRecipient(
                      request.recipientName,
                      request.recipientPhone,
                    )}
                    {request.recipientCity ? ` — ${request.recipientCity}` : ""}
                    {request.pickupRequested ? ` · ${t.requests.pickup}` : ""}
                  </p>

                  {request.status === "QUOTED" || request.status === "ACCEPTED" ? (
                    <div className="mt-3 rounded-lg bg-amber-500/15 p-3 text-xs text-amber-200">
                      <p className="font-semibold">
                        {t.requests.quote} :{" "}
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
                    <p className="mt-2 text-[13px] text-muted">
                      {t.requests.shipmentCreated}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </section>

        {/* --- Commandes boutique ------------------------------------------ */}
        <section id="commandes-boutique" className="mt-8 scroll-mt-20">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{t.shopOrders.title}</h2>
              <p className="text-[13px] text-muted">
                {t.shopOrders.intro}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {shopOrders.length > 0 && shopCurrency && (
                <span className="text-xs text-muted">
                  {t.shopOrders.spent(formatMoney(shopSpent, shopCurrency as never))}
                </span>
              )}
              <Link
                href="/boutique"
                className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark"
              >
                {t.shopOrders.browse}
              </Link>
            </div>
          </div>

          {shopOrders.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-line bg-surface p-5">
              <p className="text-sm text-muted">
                {t.shopOrders.empty}{" "}
                <Link href="/boutique" className="font-medium text-brand hover:underline">
                  {t.shopOrders.discover}
                </Link>
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {shopOrders.map((order) => (
                <li
                  key={order.id}
                  className="rounded-xl border border-line bg-surface p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {order.reference}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-medium ring-1 ring-inset ${
                        SHOP_ORDER_STYLES[order.status] ?? ""
                      }`}
                    >
                      {dictionary(locale).shop.statuses[order.status] ?? order.status}
                    </span>
                    <span className="text-[13px] text-muted">
                      {formatDate(order.createdAt)}
                    </span>
                    <span className="ml-auto text-sm font-semibold tabular-nums">
                      {formatMoney(order.totalCents, order.currency as never)}
                    </span>
                  </div>

                  <ul className="mt-2 space-y-1.5">
                    {order.lines.map((line) => (
                      <li key={line.productId} className="flex items-center gap-2">
                        <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                          {line.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={line.imageUrl}
                              alt=""
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-xs font-semibold text-muted">
                              {line.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs">
                          {line.name}
                          <span className="text-muted"> ×{line.quantity}</span>
                          {line.vendorName && (
                            <span className="block truncate text-xs text-muted">
                              {line.vendorName}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-[13px] tabular-nums text-muted">
                          {formatMoney(line.lineTotalCents, order.currency as never)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-2 flex flex-wrap gap-3 text-[13px]">
                    <Link
                      href={`/boutique/suivi?reference=${encodeURIComponent(order.reference)}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {t.shopOrders.follow}
                    </Link>
                    {order.lines[0]?.vendorName && (
                      <Link
                        href={`/compte/espace/messages?vendor=${encodeURIComponent(
                          conversations.find((row) => row.vendorName === order.lines[0]?.vendorName)
                            ?.vendorSlug ?? "",
                        )}`}
                        className="font-medium text-brand hover:underline"
                      >
                        {t.shopOrders.contact}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Le rattachement reste offert même avec des commandes déjà
              listées : une ancienne commande passée avec une autre adresse
              n'apparaît pas d'elle-même. */}
          <ClaimOrderForm />
        </section>

        {/* --- Conversations avec les boutiques ---------------------------- */}
        <section className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{t.shopMessages.title}</h2>
              <p className="text-[13px] text-muted">{t.shopMessages.intro}</p>
            </div>
            <span className="text-xs text-muted">
              {t.shopMessages.count(conversations.length)}
            </span>
          </div>

          {conversations.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-5 text-sm text-muted">
              {t.shopMessages.empty}
            </p>
          ) : (
            <div className="mt-3">
              <ClientShopConversations conversations={conversations.slice(0, 4)} />
            </div>
          )}
        </section>

        {/* --- Formulaires ------------------------------------------------- */}
        <div
          id="demande"
          className="mt-8 grid scroll-mt-20 gap-6 lg:grid-cols-[1.4fr_1fr]"
        >
          <RequestForm locale={locale} />
          <ProfileForm
            locale={locale}
            fullName={account.fullName}
            phone={account.phone}
            city={account.city}
            country={account.country}
            type={account.type}
          />
        </div>

        <p className="mt-8 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">
          {t.priceNote}
        </p>

        <DeleteAccount locale={locale} />
      </main>

      <SiteFooter />
    </>
  );
}
