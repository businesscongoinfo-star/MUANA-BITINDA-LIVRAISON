import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { flag } from "@/lib/flag";
import {
  ApiError,
  formatDate,
  getOfficeBoard,
  getOfficeInbox,
  getProfile,
  listAgencies,
  listCouriers,
  STATUS_LABELS,
  type OfficeBoard,
  type OfficeBucket,
  type Shipment,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { StatusBadge, PaymentBadge } from "@/components/status-badge";
import { ReceiveForm, AvailableAction, TransferForm } from "./actions-forms";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/**
 * Expéditions entrantes — tableau de bord d'un bureau.
 *
 * Les 9 rubriques demandées par le cahier des charges sont des **vues** sur le
 * même dossier central : un colis peut être à la fois « arrivé » et « à
 * livrer ». Les compteurs viennent de l'API, jamais d'un calcul d'écran.
 */
const BUCKETS: { value: OfficeBucket | ""; labelKey: string }[] = [
  { value: "", labelKey: "incoming/bucket-tout" },
  { value: "INCOMING", labelKey: "incoming/expeditions-entrantes" },
  { value: "PREPARING", labelKey: "incoming/bucket-preparation" },
  { value: "IN_TRANSIT", labelKey: "incoming/bucket-transit" },
  { value: "ARRIVED", labelKey: "incoming/bucket-arrivees" },
  { value: "TO_RECEIVE", labelKey: "incoming/bucket-receptionner" },
  { value: "READY_FOR_PICKUP", labelKey: "incoming/bucket-retrait" },
  { value: "TO_DELIVER", labelKey: "incoming/bucket-livrer" },
  { value: "DELIVERED", labelKey: "incoming/bucket-livrees" },
  { value: "INCIDENTS", labelKey: "incoming/bucket-incidents" },
];

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

async function Row({
  shipment,
  couriers,
  agencies,
  agencyId,
}: {
  shipment: Shipment;
  couriers: { id: string; fullName: string }[];
  agencies: { id: string; code: string; name: string; city: string }[];
  agencyId: string | null;
}) {
  const text = adminText(await currentLocale());
  const stop = (shipment.stops ?? []).find((item) => item.agencyId === agencyId);
  const received = stop?.status === "RECEIVED";
  const canReceive = Boolean(stop) && !received && stop?.status !== "CLOSED";

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={`/admin/shipments/${shipment.id}`}
            className="font-mono text-sm font-semibold text-brand-dark hover:underline"
          >
            {shipment.trackingNumber}
          </Link>
          <p className="mt-0.5 truncate text-sm">{shipment.description ?? "—"}</p>
          <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted">
            <span aria-hidden>{flag(shipment.originCountry)}</span>
            {shipment.originCity ?? "—"}
            <span>→</span>
            <span aria-hidden>{flag(shipment.destinationCountry)}</span>
            {shipment.destinationCity ?? "—"}
            {shipment.transportMode && (
              <span className="rounded bg-black/[0.04] px-1.5 py-0.5 text-xs">
                {shipment.transportMode === "AIR"
                  ? text("incoming/aerien")
                  : shipment.transportMode === "SEA"
                    ? text("incoming/maritime")
                    : shipment.transportMode === "ROAD"
                      ? text("incoming/routier")
                      : text("incoming/ferroviaire")}
              </span>
            )}
            {shipment.overdue && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-300">{text("incoming/eta-depasse")}</span>
            )}
          </p>
          <p className="mt-1 text-xs text-muted">
            {shipment.recipient?.fullName ?? "—"} ·{" "}
            {shipment.recipient?.phone ?? "—"} · reçu le{" "}
            {formatDate(shipment.createdAt)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusBadge status={shipment.status} />
          <PaymentBadge status={shipment.paymentStatus} />
          <span className="text-xs text-muted">
            {stop
              ? stop.status === "ANNOUNCED"
                ? text("incoming/transmis-non-recu")
                : stop.status === "RECEIVED"
                  ? text("incoming/recu-physique")
                  : stop.status === "DEPARTED"
                    ? text("incoming/parti")
                    : stop.status
              : text("incoming/hors-etape")}
          </span>
        </div>
      </div>

      {shipment.buckets && shipment.buckets.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {shipment.buckets.map((bucket) => (
            <span
              key={bucket}
              className="rounded-full bg-black/[0.04] px-2 py-0.5 text-xs text-muted"
            >
              {(() => {
                const found = BUCKETS.find((item) => item.value === bucket);
                return found ? text(found.labelKey) : bucket;
              })()}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {canReceive ? (
          <details>
            <summary className="cursor-pointer text-xs font-semibold text-brand-dark">{text("incoming/receptionner-colis")}</summary>
            <ReceiveForm
              id={shipment.id}
              trackingNumber={shipment.trackingNumber}
              expectedWeight={shipment.weightKg}
              couriers={couriers}
            />
          </details>
        ) : received ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <AvailableAction id={shipment.id} />
            <Link
              href={`/admin/shipments/${shipment.id}#remise`}
              className="mt-2 inline-flex min-h-8 w-fit items-center self-start rounded-lg bg-emerald-700 px-3 py-1.5 text-[13px] font-semibold text-white"
            >
              {text("proof/remettre")}
            </Link>
          </div>
        ) : null}

        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">{text("incoming/transmettre-bureau")}</summary>
          <TransferForm id={shipment.id} agencies={agencies} />
        </details>
      </div>
    </li>
  );
}

/**
 * `searchParams` est typé localement plutôt que via `PageProps<...>` : le type
 * global n'est généré par Next qu'après un build de la route.
 */
export default async function IncomingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const bucket = (first(params.bucket) ?? "") as OfficeBucket | "";
  const search = first(params.search) ?? "";
  const originCountry = first(params.originCountry) ?? "";
  const destinationCountry = first(params.destinationCountry) ?? "";
  const transportMode = first(params.transportMode) ?? "";
  const createdFrom = first(params.createdFrom) ?? "";
  const etaFrom = first(params.etaFrom) ?? "";
  const page = Number.parseInt(first(params.page) ?? "1", 10) || 1;

  let board: OfficeBoard | null = null;
  let inbox: Awaited<ReturnType<typeof getOfficeInbox>> | null = null;
  let agencies: { id: string; code: string; name: string; city: string }[] = [];
  let couriers: { id: string; fullName: string }[] = [];
  let profile: { agencyId?: string | null } | null = null;
  let error: string | null = null;

  try {
    const session = await readSession();
    profile = (await getProfile(session).catch(() => null)) as
      | { agencyId?: string | null }
      | null;

    [board, inbox] = await Promise.all([
      getOfficeBoard(
        {
          bucket: bucket || undefined,
          search: search || undefined,
          originCountry: originCountry || undefined,
          destinationCountry: destinationCountry || undefined,
          transportMode: transportMode || undefined,
          createdFrom: createdFrom || undefined,
          etaFrom: etaFrom || undefined,
          page,
          pageSize: 15,
        },
        session,
      ),
      getOfficeInbox(session).catch(() => null),
    ]);

    const [agencyPage, courierList] = await Promise.all([
      listAgencies({ pageSize: 100 }, session).catch(() => null),
      listCouriers(session).catch(() => []),
    ]);
    agencies = (agencyPage?.data ?? []).map((agency) => ({
      id: agency.id,
      code: agency.code,
      name: agency.name,
      city: agency.city,
    }));
    couriers = courierList;
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? text("incoming/api-repondu")
            .replace("{status}", String(cause.status))
            .replace("{message}", cause.message)
        : text("incoming/impossible-api");
  }

  const counts = (board?.counts ?? {}) as Record<string, number>;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("incoming/expeditions-entrantes")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("incoming/dossiers-transmis")}
          </p>
        </div>
        <PrintLink
          href="/admin/rapport/arrivages"
          params={{
            bucket,
            search,
            originCountry,
            destinationCountry,
            transportMode,
            createdFrom,
            etaFrom,
          }}
        >
          {text("impression/imprimer")}
        </PrintLink>
        {inbox && (
          <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs">
            <span className="font-semibold text-foreground">
              {inbox.unread}
            </span>{" "}
            nouvelle(s) transmission(s)
            {profile?.agencyId && (
              <span className="ml-1 text-muted">· bureau {profile.agencyId.slice(0, 8)}</span>
            )}
          </div>
        )}
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <nav className="flex flex-wrap gap-1.5">
        {BUCKETS.map((item) => {
          const active = item.value === bucket;
          const count = item.value ? counts[item.value] ?? 0 : board?.meta.total ?? 0;
          return (
            <Link
              key={item.value || "all"}
              href={{
                pathname: "/admin/incoming",
                query: { ...(item.value ? { bucket: item.value } : {}) },
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                active
                  ? "border-brand bg-brand/10 font-semibold text-brand-dark"
                  : "border-line bg-surface text-muted hover:text-foreground"
              }`}
            >
              {text(item.labelKey)}
              <span className="ml-1 rounded bg-black/[0.05] px-1 text-xs">
                {count}
              </span>
            </Link>
          );
        })}
      </nav>

      <form className="grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-3 lg:grid-cols-6">
        <input
          name="search"
          defaultValue={search}
          placeholder={text("incoming/recherche-ph")}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm sm:col-span-2"
        />
        <input
          name="originCountry"
          defaultValue={originCountry}
          placeholder={text("incoming/pays-expediteur-cn")}
          maxLength={2}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm uppercase"
        />
        <input
          name="destinationCountry"
          defaultValue={destinationCountry}
          placeholder={text("incoming/pays-dest-ph")}
          maxLength={2}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm uppercase"
        />
        <select
          name="transportMode"
          aria-label={text("incoming/transport")}
          defaultValue={transportMode}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
        >
          <option value="">{text("incoming/tout-transport")}</option>
          <option value="SEA">{text("incoming/maritime")}</option>
          <option value="AIR">{text("incoming/aerien")}</option>
          <option value="ROAD">{text("incoming/routier")}</option>
          <option value="RAIL">{text("incoming/ferroviaire")}</option>
        </select>
        <input
          type="date"
          name="createdFrom"
          aria-label={text("incoming/enregistre-depuis")}
          title={text("incoming/enregistre-depuis")}
          defaultValue={createdFrom}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
        />
        <input
          type="date"
          name="etaFrom"
          aria-label={text("incoming/arrivee-depuis")}
          title={text("incoming/arrivee-depuis")}
          defaultValue={etaFrom}
          className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
        />
        {bucket && <input type="hidden" name="bucket" value={bucket} />}
        <button
          type="submit"
          className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold"
        >
          Filtrer
        </button>
      </form>

      {board && board.data.length === 0 && (
        <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          {text("incoming/aucun-dossier-dans-cette-rubrique-pour-votre-b")}
        </p>
      )}

      <ul className="space-y-3">
        {board?.data.map((shipment) => (
          <Row
            key={shipment.id}
            shipment={shipment}
            couriers={couriers}
            agencies={agencies}
            agencyId={board.agencyId ?? profile?.agencyId ?? null}
          />
        ))}
      </ul>

      {board && board.meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            Page {board.meta.page} / {board.meta.totalPages} ·{" "}
            {board.meta.total} dossier(s)
          </span>
          <div className="flex gap-2">
            {board.meta.page > 1 && (
              <Link
                className="rounded-lg border border-line px-2 py-1"
                href={{
                  pathname: "/admin/incoming",
                  query: {
                    ...(bucket ? { bucket } : {}),
                    ...(search ? { search } : {}),
                    page: board.meta.page - 1,
                  },
                }}
              >
                {text("incoming/precedent")}
              </Link>
            )}
            {board.meta.page < board.meta.totalPages && (
              <Link
                className="rounded-lg border border-line px-2 py-1"
                href={{
                  pathname: "/admin/incoming",
                  query: {
                    ...(bucket ? { bucket } : {}),
                    ...(search ? { search } : {}),
                    page: board.meta.page + 1,
                  },
                }}
              >{text("incoming/suivant")}</Link>
            )}
          </div>
        </div>
      )}

      {inbox && inbox.data.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-sm font-semibold">{text("incoming/messages-internes-recents")}</h2>
          <ul className="mt-2 space-y-1.5">
            {inbox.data.slice(0, 8).map((message) => (
              <li key={message.id} className="text-xs">
                <span
                  className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${
                    message.readAt ? "bg-surface-2" : "bg-brand"
                  }`}
                />
                <Link
                  href={`/admin/shipments/${message.shipmentId}`}
                  className="font-medium hover:underline"
                >
                  {message.title}
                </Link>
                <span className="text-muted"> · {formatDate(message.createdAt)}</span>
                {message.body && (
                  <p className="ml-3 text-muted">{message.body}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-[13px] text-muted">
        Statuts : {Object.values(STATUS_LABELS).join(" · ")}
      </p>
    </div>
  );
}
