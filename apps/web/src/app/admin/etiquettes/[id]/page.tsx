import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/logo";
import { getShipment } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { QrCode } from "@/components/qr-code";
import { absoluteUrl } from "@/lib/site-url";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { LabelToolbar } from "../format";
import { brand, brandRest } from "@/lib/brand";

export const instant = false;

type LabelShipment = Awaited<ReturnType<typeof getShipment>>;

/**
 * Talons à coller sur les cartons.
 *
 * Un colis peut être constitué de plusieurs cartons (`quantity`) : on imprime
 * alors **un talon par carton**, numéroté « 2 / 5 ». Sans cette numérotation,
 * un carton se retrouve sans étiquette au dépôt et devient introuvable.
 *
 * La page est réservée au personnel : elle porte le nom et le téléphone du
 * client. Elle est rendue côté serveur, à la requête, pour que l'impression
 * ne dépende ni du JavaScript ni d'un chargement différé.
 */
export default async function LabelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string; copies?: string; imprimer?: string }>;
}) {
  const text = adminText(await currentLocale());
  const session = await readSession();
  if (!session.token) notFound();

  const { id } = await params;
  const query = await searchParams;
  const format = query.format === "a4" ? "a4" : "label";

  // Une panne d'API (réveil Render, timeout) n'est pas une « expédition
  // introuvable » : on affiche le panneau de problème avec son bouton
  // réessayer, comme sur la fiche du colis — sans tomber sur l'écran d'erreur.
  let shipment: LabelShipment = null;
  let problem: AdminApiProblem | null = null;
  try {
    shipment = await getShipment(id, session);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }
  if (!shipment) {
    if (!problem) notFound();
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <div className="mb-4">
          <Link
            href="/admin/shipments"
            className="text-sm text-muted hover:text-foreground"
          >
            ← Retour aux expéditions
          </Link>
        </div>
        <ApiErrorPanel problem={problem} />
      </main>
    );
  }

  // Un talon par carton, borné : une saisie erronée de « 900 » ne doit pas
  // lancer 900 pages à l'imprimante.
  const cartons = Math.min(
    30,
    Math.max(1, Number(query.copies) || shipment.quantity || 1),
  );
  const copies = Array.from({ length: cartons }, (_, index) => index + 1);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 print:max-w-none print:p-0">
      <style>
        {format === "label"
          ? "@page{size:100mm 150mm;margin:0}@media print{html,body{height:auto;min-height:0}}"
          : "@page{size:A4 portrait;margin:8mm}"}
      </style>
      <div className="mb-4 print:hidden">
        <Link
          href={`/admin/shipments/${shipment.id}`}
          className="text-sm text-muted hover:text-foreground"
        >
          {text("impression/retour-colis").replace("{n}", shipment.trackingNumber)}
        </Link>
      </div>

      <LabelToolbar
        format={format}
        count={copies.length}
        current={`/admin/etiquettes/${shipment.id}`}
        auto={Boolean(query.imprimer)}
      />

      <div
        className={
          format === "label"
            ? "flex flex-col gap-4 print:block"
            : "grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2"
        }
      >
        {copies.map((copy) => (
          <Label
            key={copy}
            shipment={shipment}
            copy={copy}
            total={copies.length}
            format={format}
          />
        ))}
      </div>
    </main>
  );
}

function Label({
  shipment,
  copy,
  total,
  format,
}: {
  shipment: NonNullable<LabelShipment>;
  copy: number;
  total: number;
  format: "label" | "a4";
}) {
  const route =
    [shipment.originCity ?? shipment.originCountry, shipment.destinationCity ?? shipment.destinationCountry]
      .filter(Boolean)
      .join(" → ");

  return (
    <article
      className={`label-sheet break-inside-avoid rounded-xl border-2 border-black bg-white p-4 text-black ${
        format === "label" ? "label-sheet--roll" : "label-sheet--a4"
      }`}
    >
      <header className="flex items-start justify-between gap-3 border-b border-black/30 pb-2">
        <div className="flex items-center gap-2">
          <Logo size="sm" />
          <div className="text-[10px] font-semibold uppercase leading-tight tracking-wide">
            {brand().short}
            <br />
            {brandRest()}
          </div>
        </div>
        <div className="text-right text-[10px] leading-tight">
          {total > 1 && (
            <p className="font-bold">
              CARTON {copy} / {total}
            </p>
          )}
          <p>{shipment.priority === "EXPRESS" ? "EXPRESS" : "STANDARD"}</p>
        </div>
      </header>

      {/* Le numéro de suivi est l'information que l'agent lit de loin, à
          travers un carton empilé : il domine visuellement. */}
      <p className="mt-3 text-[10px] uppercase tracking-wider text-black/60">
        Numéro de suivi
      </p>
      <p className="font-mono text-2xl font-bold leading-tight tracking-tight">
        {shipment.trackingNumber}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3 text-[11px] leading-snug">
        <div>
          <p className="text-[9px] uppercase tracking-wider text-black/60">De</p>
          <p className="font-semibold">{shipment.sender?.fullName ?? "—"}</p>
          <p>{shipment.originAgency?.name ?? shipment.originCity ?? shipment.originCountry}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-black/60">À</p>
          <p className="font-semibold">{shipment.recipient?.fullName ?? "—"}</p>
          <p>{shipment.destinationAgency?.name ?? shipment.destinationCity ?? shipment.destinationCountry}</p>
        </div>
      </div>

      <p className="mt-2 text-[11px] font-medium">{route}</p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px]">
        {shipment.weightKg ? <span>{shipment.weightKg} kg</span> : null}
        {shipment.volumeM3 ? <span>{shipment.volumeM3} m³</span> : null}
        <span>{shipment.quantity} colis</span>
        {shipment.clientRef ? <span>Réf. client {shipment.clientRef}</span> : null}
      </div>

      {/* Téléphone du destinataire : indispensable pour appeler à l'arrivée.
          Le talon ne quitte pas les mains de l'équipe. */}
      <p className="mt-2 border-t border-black/20 pt-2 text-[10px]">
        Tél. destinataire : <span className="font-semibold">{shipment.recipient?.phone ?? "—"}</span>
      </p>

      {/* Même lien que le reçu : l'équipe ouvre la fiche avec « Scanner un
          colis », le client ouvre son suivi avec son propre téléphone. */}
      <div className="mt-2 flex items-center gap-3">
        <QrCode
          value={absoluteUrl(`/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`)}
          label={`QR code du colis ${shipment.trackingNumber}`}
          className="size-[48mm] shrink-0"
        />
        <p className="text-[11px] leading-snug">Scannez ce code pour suivre le colis.</p>
      </div>
    </article>
  );
}
