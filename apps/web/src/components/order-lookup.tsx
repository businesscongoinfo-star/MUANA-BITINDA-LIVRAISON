"use client";

import { useState } from "react";
import { getShopOrder, type ShopOrderStatus } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

type ShopText = Dictionary["shop"];
type Found = {
  reference: string;
  status: ShopOrderStatus;
  totalCents: number;
  currency: string;
  createdAt: string;
  lines: { name: string; quantity: number; lineTotalCents: number }[];
};

/**
 * Relecture d'une commande hors connexion comprise.
 *
 * Si le réseau manque, l'écran le dit franchement (« impossible de vérifier
 * maintenant ») au lieu d'afficher « aucune commande ne correspond » — c'est
 * la différence entre une panne et un vrai refus.
 */
export function OrderLookup({
  t,
  locale,
  reference,
}: {
  t: ShopText;
  locale: Locale;
  /** Référence pré-remplie : le lien vient d'une commande du client connecté. */
  reference?: string;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "notfound" | "offline">("idle");

  async function lookup(formData: FormData) {
    const reference = String(formData.get("reference") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    setState("loading");
    setFound(null);
    try {
      const order = await getShopOrder(reference, phone);
      if (!order) {
        setState("notfound");
        return;
      }
      setFound(order as Found);
      setState("idle");
    } catch {
      setState("offline");
    }
  }

  const money = (cents: number, currency: string) =>
    new Intl.NumberFormat(locale === "en" ? "en-GB" : locale === "pt" ? "pt-BR" : "fr-FR", {
      style: "currency",
      currency,
    }).format(cents / 100);

  return (
    <div className="mt-6">
      <form action={lookup} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted">{t.orderRef}</span>
          <input
            name="reference"
            required
            defaultValue={reference ?? ""}
            placeholder="CMD-2026-000001"
            className="h-10 w-full rounded-xl border border-line bg-background px-3 text-xs"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted">{t.last4}</span>
          <input
            name="phone"
            required
            inputMode="numeric"
            className="h-10 w-full rounded-xl border border-line bg-background px-3 text-xs"
          />
        </label>
        <button
          type="submit"
          className="mt-auto h-10 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-dark"
        >
          {t.lookup}
        </button>
      </form>

      {state === "notfound" && (
        <p className="mt-4 rounded-xl bg-rose-500/15 px-4 py-3 text-xs text-rose-300">{t.notFound}</p>
      )}
      {state === "offline" && (
        <p className="mt-4 rounded-xl bg-amber-500/15 px-4 py-3 text-xs text-amber-200">
          {t.offline} — {t.queuedText}
        </p>
      )}

      {found && (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm font-semibold">{found.reference}</p>
            <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand-dark">
              {t.status} : {t.statuses[found.status] ?? found.status}
            </span>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {found.lines.map((line) => (
              <li key={line.name} className="flex justify-between py-2 text-xs">
                <span>
                  {line.name} × {line.quantity}
                </span>
                <span className="font-medium">{money(line.lineTotalCents, found.currency)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-line pt-3 text-sm font-semibold">
            <span>{t.total}</span>
            <span className="text-brand-dark">{money(found.totalCents, found.currency)}</span>
          </p>
          <p className="mt-2 text-[11px] text-muted">{t.paymentLater}</p>
        </div>
      )}
    </div>
  );
}
