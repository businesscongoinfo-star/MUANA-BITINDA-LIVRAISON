"use client";

import { useActionState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useLocale } from "@/lib/i18n/client";
import { shopMoney } from "@/lib/shop-format";
import type { MarketplaceSettings, VendorRecord } from "@/lib/api";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { deleteVendorShop, reviewVendorShop, saveMarketplaceSettings } from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "text-[13px] font-medium text-muted";

const percent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)} %`;

const STATUS_STYLE: Record<VendorRecord["status"], string> = {
  PENDING: "bg-amber-500/20 text-amber-300",
  ACTIVE: "bg-emerald-500/20 text-emerald-300",
  SUSPENDED: "bg-rose-500/20 text-rose-300",
};

/**
 * Décision sur une boutique.
 *
 * Un seul formulaire par boutique : valider, suspendre, fixer la commission et
 * laisser un motif. Ce sont les mêmes trois boutons et le même taux, les
 * séparer aurait obligé à deux allers-retours pour approuver un vendeur à 5 %.
 */
export function VendorReviewForm({ vendor }: { vendor: VendorRecord }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(reviewVendorShop, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-end">
      <input type="hidden" name="id" value={vendor.id} />

      <label className="block">
        <span className={label}>{text("boutique/place-commission")}</span>
        <input
          name="commission"
          defaultValue={(vendor.commissionBps / 100).toString()}
          inputMode="decimal"
          className={input}
        />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/place-motif")}</span>
        <input name="note" defaultValue={vendor.reviewNote} maxLength={300} className={input} />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          name="status"
          value="ACTIVE"
          disabled={saving}
          className="rounded-lg bg-brand px-3 py-2 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
        >
          {text("boutique/place-valider")}
        </button>
        <button
          type="submit"
          name="status"
          value="PENDING"
          disabled={saving}
          className="rounded-lg border border-line px-3 py-2 text-[13px] font-medium hover:border-brand/40 disabled:opacity-60"
        >
          {text("boutique/place-remettre-attente")}
        </button>
        <button
          type="submit"
          name="status"
          value="SUSPENDED"
          disabled={saving}
          className="rounded-lg border border-rose-500/30 px-3 py-2 text-[13px] font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-60"
        >
          {text("boutique/place-suspendre")}
        </button>
      </div>

      <p className="sm:col-span-3 text-[13px] text-muted">
        {text("boutique/place-commission-aide")}
      </p>
      {state.error && (
        <p role="alert" className="sm:col-span-3 rounded-lg bg-rose-500/15 px-3 py-2 text-[13px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="sm:col-span-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-[13px] text-emerald-300">
          {state.ok}
        </p>
      )}
    </form>
  );
}

export function VendorCard({ vendor }: { vendor: VendorRecord }) {
  const text = useAdminText();
  const [removed, remove, removing] = useActionState(deleteVendorShop, EMPTY_ACTION_STATE);
  const statusLabel =
    vendor.status === "ACTIVE"
      ? text("boutique/place-active")
      : vendor.status === "PENDING"
        ? text("boutique/place-attente")
        : text("boutique/place-suspendue");

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{vendor.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[vendor.status]}`}>
              {statusLabel}
            </span>
            {!vendor.open && (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">
                {text("fournisseur/fermer")}
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] text-muted">
            /boutique/b/{vendor.slug}
            {vendor.city ? ` · ${vendor.city}` : ""}
            {vendor.country ? ` (${vendor.country})` : ""}
          </p>
          {vendor.description && (
            <p className="mt-1 line-clamp-2 text-xs text-muted">{vendor.description}</p>
          )}
        </div>
        <div className="text-right text-[13px] text-muted">
          <p className="font-medium text-foreground">{percent(vendor.commissionBps)}</p>
          <p>{text("fournisseur/commission")}</p>
        </div>
      </div>

      <dl className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
        <div>
          <dt className="text-muted">{text("boutique/place-proprietaire")}</dt>
          <dd className="font-medium">{vendor.ownerEmail ?? vendor.ownerUid}</dd>
        </div>
        <div>
          <dt className="text-muted">{text("boutique/place-contact")}</dt>
          <dd className="font-medium">
            {[vendor.contactName, vendor.phone].filter(Boolean).join(" · ") || "—"}
          </dd>
        </div>
      </dl>

      <div className="mt-3 border-t border-line pt-3">
        <VendorReviewForm vendor={vendor} />
        <form action={remove} className="mt-3">
          <input type="hidden" name="id" value={vendor.id} />
          <ConfirmSubmit
            label={text("boutique/supprimer")}
            question={text("boutique/supprimer-sur")}
            busy={removing}
          />
          {removed.error && (
            <p role="alert" className="mt-2 text-sm text-danger">{removed.error}</p>
          )}
        </form>
      </div>

      {vendor.reviewedAt && (
        <p className="mt-2 text-xs text-muted">
          {vendor.reviewedBy} · {new Date(vendor.reviewedAt).toLocaleDateString("fr-FR")}
        </p>
      )}
    </li>
  );
}

/** Réglages de la place de marché : validation automatique et taux par défaut. */
export function MarketplaceSettingsForm({ settings }: { settings: MarketplaceSettings }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveMarketplaceSettings, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      <label className="flex items-start gap-2 text-xs sm:col-span-2">
        <input type="checkbox" name="autoApprove" defaultChecked={settings.autoApprove} className="mt-0.5" />
        <span>
          <span className="font-medium">{text("boutique/place-auto")}</span>
          <span className="mt-0.5 block text-[13px] text-muted">
            {text("boutique/place-auto-aide")}
          </span>
        </span>
      </label>

      <label className="block">
        <span className={label}>{text("boutique/place-taux-defaut")}</span>
        <input
          name="defaultCommission"
          defaultValue={(settings.defaultCommissionBps / 100).toString()}
          inputMode="decimal"
          className={input}
        />
      </label>

      <div className="flex items-end">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-brand px-3 py-2 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
        >
          {text("fournisseur/enregistrer")}
        </button>
      </div>

      {state.error && (
        <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-500/15 px-3 py-2 text-[13px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="sm:col-span-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-[13px] text-emerald-300">
          {state.ok}
        </p>
      )}
    </form>
  );
}

/** Bandeau de synthèse : ce que la place de marché rapporte et ce qu'elle doit. */
export function MarketplaceSummary({
  vendors,
  commissions,
  pending,
}: {
  vendors: number;
  /** Un montant par devise ; vide quand rien n'a encore été vendu. */
  commissions: Record<string, number>;
  pending: number;
}) {
  const text = useAdminText();
  const locale = useLocale();
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-[13px] text-muted">{text("boutique/place-onglet")}</p>
        <p className="mt-1 text-xl font-semibold">{vendors}</p>
      </div>
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-[13px] text-muted">{text("boutique/place-attente")}</p>
        <p className="mt-1 text-xl font-semibold">{pending}</p>
      </div>
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-[13px] text-muted">{text("boutique/place-total-commissions")}</p>
        <p className="mt-1 text-xl font-semibold">
          {Object.entries(commissions).length === 0
            ? "0"
            : Object.entries(commissions)
                .map(([currency, cents]) => shopMoney(cents, currency, locale))
                .join(" + ")}
        </p>
      </div>
    </div>
  );
}
