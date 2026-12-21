"use client";

import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { AdminShopProduct, ShopOrderRecord } from "@/lib/api";
import { ProductImages } from "@/components/product-images";
import { removeProduct, saveOrderStatus, saveProduct, toggleProduct } from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(cents / 100);

/**
 * Articles et commandes, côté équipe.
 *
 * Un article enregistré sans être publié reste visible ici et n'apparaît pas
 * sur le site : c'est ce qui permet de préparer un catalogue avant l'ouverture,
 * plutôt que de publier un brouillon pour le corriger ensuite.
 */
export function BoutiqueAdmin({
  products,
  orders,
  newCount,
}: {
  products: AdminShopProduct[];
  orders: ShopOrderRecord[];
  newCount: number;
}) {
  const text = useAdminText();
  const [editing, setEditing] = useState<AdminShopProduct | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {text("boutique/articles")} · {products.length}
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setCreating((value) => !value);
            }}
            className="rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
          >
            {text("boutique/nouvel-article")}
          </button>
        </div>

        {(creating || editing) && (
          <ProductForm
            key={editing?.id ?? "new"}
            product={editing}
            onDone={() => {
              setEditing(null);
              setCreating(false);
            }}
          />
        )}

        {products.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {text("boutique/aucun-article")}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {products.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                onEdit={() => {
                  setCreating(false);
                  setEditing(product);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {text("boutique/commandes")} · {orders.length}
          </h2>
          {newCount > 0 && (
            <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
              {newCount} {text("boutique/nouvelles")}
            </span>
          )}
        </div>

        {orders.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {text("boutique/aucune-commande")}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ProductRow({ product, onEdit }: { product: AdminShopProduct; onEdit: () => void }) {
  const text = useAdminText();
  const [toggleState, toggle, toggling] = useActionState(toggleProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(removeProduct, EMPTY_ACTION_STATE);

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 p-4">
      {product.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt=""
          className="size-14 shrink-0 rounded-lg border border-line object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{product.name}</p>
        <p className="mt-0.5 text-[11px] text-muted">
          {money(product.priceCents, product.currency)}
          {product.stock === null
            ? ` · ${text("boutique/stock-non-suivi")}`
            : ` · ${product.stock} ${text("boutique/en-stock")}`}
        </p>
        {product.description && (
          <p className="mt-1 line-clamp-2 text-[11px] text-muted">{product.description}</p>
        )}
        {(toggleState.error || removeState.error) && (
          <p className="mt-1 text-[11px] text-rose-300">
            {toggleState.error ?? removeState.error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
            product.available && product.stock !== 0
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-200"
              : "bg-surface-2 text-muted ring-slate-200"
          }`}
        >
          {product.stock === 0 ? text("boutique/epuise") : text("boutique/disponible")}
        </span>
        <button
          type="button"
          onClick={onEdit}
          className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium hover:border-brand"
        >
          {text("boutique/modifier")}
        </button>
        <form action={toggle}>
          <input type="hidden" name="id" value={product.id} />
          <input type="hidden" name="published" value="true" />
          <button
            type="submit"
            disabled={toggling}
            className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium hover:border-brand disabled:opacity-50"
          >
            {text("boutique/publier")}
          </button>
        </form>
        <form action={remove}>
          <input type="hidden" name="id" value={product.id} />
          <button
            type="submit"
            disabled={removing}
            className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
          >
            {text("boutique/supprimer")}
          </button>
        </form>
      </div>
    </li>
  );
}

function ProductForm({
  product,
  onDone,
}: {
  product: AdminShopProduct | null;
  onDone: () => void;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveProduct, EMPTY_ACTION_STATE);

  return (
    <form
      action={async (formData) => {
        await save(formData);
      }}
      className="mt-3 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
    >
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/nom")}</span>
        <input name="name" defaultValue={product?.name ?? ""} required className={input} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/prix")}</span>
        <input
          name="price"
          inputMode="decimal"
          defaultValue={product ? (product.priceCents / 100).toFixed(2) : ""}
          placeholder="12,50"
          required
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/devise")}</span>
        <select name="currency" defaultValue={product?.currency ?? "USD"} className={input}>
          {["USD", "EUR", "CDF", "XAF", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/stock")}</span>
        <input
          name="stock"
          type="number"
          min={0}
          defaultValue={product?.stock ?? ""}
          placeholder={text("boutique/stock-non-suivi")}
          className={input}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-muted">{text("boutique/description")}</span>
        <textarea
          name="description"
          rows={3}
          defaultValue={product?.description ?? ""}
          className={input}
        />
      </label>
      <ProductImages
        initialMain={product?.imageUrl ?? null}
        initialGallery={product?.images ?? []}
      />

      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/rayon")}</span>
        <input name="category" defaultValue={product?.category ?? ""} className={input} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/reference")}</span>
        <input name="sku" defaultValue={product?.sku ?? ""} className={input} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/prix-barre")}</span>
        <input
          name="compareAt"
          inputMode="decimal"
          defaultValue={
            product?.compareAtCents != null ? (product.compareAtCents / 100).toFixed(2) : ""
          }
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("boutique/poids")}</span>
        <input
          name="weightGrams"
          type="number"
          min={0}
          defaultValue={product?.weightGrams ?? ""}
          className={input}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-muted">{text("boutique/mots-cles")}</span>
        <input name="tags" defaultValue={product?.tags ?? ""} className={input} />
      </label>
      <label className="flex items-center gap-2 text-[11px] font-medium">
        <input type="checkbox" name="published" defaultChecked={product?.published ?? true} />
        {text("boutique/publier-maintenant")}
      </label>

      {state.error && (
        <p className="sm:col-span-2 rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="sm:col-span-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {saving ? text("boutique/enregistrement") : text("boutique/enregistrer")}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-xl border border-line px-4 py-2 text-xs font-medium"
        >
          {text("boutique/fermer")}
        </button>
      </div>
    </form>
  );
}

function OrderCard({ order }: { order: ShopOrderRecord }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveOrderStatus, EMPTY_ACTION_STATE);

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-semibold">{order.reference}</p>
          <p className="mt-0.5 text-[11px] text-muted">
            {order.fullName} · {order.phone}
            {order.city ? ` · ${order.city}` : ""}
          </p>
        </div>
        <p className="text-sm font-semibold text-brand-dark">
          {money(order.totalCents, order.currency)}
        </p>
      </div>

      <ul className="mt-2 text-[11px] text-muted">
        {order.lines.map((line) => (
          <li key={line.productId}>
            {line.name} × {line.quantity} — {money(line.lineTotalCents, order.currency)}
          </li>
        ))}
      </ul>
      {order.note && <p className="mt-1 text-[11px] italic text-muted">{order.note}</p>}

      <form action={save} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={order.id} />
        <label className="block">
          <span className="text-[10px] font-medium text-muted">{text("boutique/statut")}</span>
          <select name="status" defaultValue={order.status} className={input}>
            <option value="NEW">{text("boutique/statut-new")}</option>
            <option value="CONFIRMED">{text("boutique/statut-confirmed")}</option>
            <option value="PREPARING">{text("boutique/statut-preparing")}</option>
            <option value="READY">{text("boutique/statut-ready")}</option>
            <option value="DELIVERED">{text("boutique/statut-delivered")}</option>
            <option value="CANCELLED">{text("boutique/statut-cancelled")}</option>
          </select>
        </label>
        <label className="block min-w-48 flex-1">
          <span className="text-[10px] font-medium text-muted">{text("boutique/note-interne")}</span>
          <input
            name="internalNote"
            defaultValue={order.internalNote ?? ""}
            className={input}
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {text("boutique/enregistrer")}
        </button>
        {state.error && (
          <p className="basis-full text-[11px] text-rose-300">{state.error}</p>
        )}
      </form>
    </li>
  );
}
