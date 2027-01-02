import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import {
  ApiError,
  formatDate,
  listContainers,
  type Container,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

const MODE_LABELS: Record<string, string> = {
  SEA: "Maritime",
  AIR: "Aérien",
  ROAD: "Routier",
  RAIL: "Ferroviaire",
};

/**
 * Conteneurs et groupages.
 *
 * Un conteneur rassemble les colis de plusieurs clients. Le bureau voit le
 * manifeste complet ; un client ne reçoit que **ses** colis (le filtre est
 * appliqué par l'API, pas par l'écran).
 */
export default async function ContainersPage() {
  const text = adminText(await currentLocale());
  let containers: Container[] = [];
  let error: string | null = null;

  try {
    const session = await readSession();
    containers = await listContainers(session);
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Conteneurs et groupages
        </h1>
        <p className="mt-1 text-sm text-muted">
          Regroupez les colis d&apos;un même départ : chaque client ne voit que
          ses marchandises, le bureau voit le manifeste.
        </p>
        </div>
        {containers.length > 0 && (
          <PrintLink href="/admin/rapport/conteneurs">{text("impression/imprimer")}</PrintLink>
        )}
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {containers.length === 0 && !error && (
        <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          Aucun conteneur enregistré. Créez-en un depuis l&apos;API
          (<code className="text-[13px]">POST /api/containers</code>) ou
          rattachez des colis à un groupage existant.
        </p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {containers.map((container) => (
          <li
            key={container.id}
            className="rounded-xl border border-line bg-surface p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-sm font-semibold">{container.number}</p>
                <p className="text-xs text-muted">
                  {container.departurePort ?? "—"} → {container.arrivalPort ?? "—"} ·{" "}
                  {MODE_LABELS[container.transportMode] ?? container.transportMode}
                </p>
              </div>
              <span className="rounded bg-black/[0.04] px-2 py-0.5 text-xs uppercase text-muted">
                {container.status}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted">{text("finance/th-colis")}</dt>
                <dd className="font-semibold">{container.shipments ?? 0}</dd>
              </div>
              <div>
                <dt className="text-muted">{text("containers/pieces")}</dt>
                <dd className="font-semibold">{container.parcels ?? 0}</dd>
              </div>
              <div>
                <dt className="text-muted">Poids</dt>
                <dd className="font-semibold">{container.weightKg ?? 0} kg</dd>
              </div>
            </dl>
            <p className="mt-2 text-[13px] text-muted">
              {container.billOfLading ? `Connaissement ${container.billOfLading}` : "Sans connaissement"}
              {container.departureAt
                ? ` · départ ${formatDate(container.departureAt)}`
                : ""}
            </p>
            <div className="mt-3">
              <PrintLink href="/admin/rapport/conteneur" params={{ id: container.id }}>
                {text("impression/manifeste-lien")}
              </PrintLink>
            </div>
          </li>
        ))}
      </ul>

      <p className="text-[13px] text-muted">
        Astuce : depuis la fiche d&apos;un colis, rattachez-le à un conteneur
        pour qu&apos;il apparaisse dans le manifeste.{" "}
        <Link href="/admin/shipments" className="text-brand-dark underline">
          {text("containers/voir-les-expeditions")}
        </Link>
      </p>
    </div>
  );
}
