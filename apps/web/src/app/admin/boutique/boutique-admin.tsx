"use client";

import { PrintLink } from "@/components/print-link";
import { startTransition, useActionState, useMemo, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { AdminShopProduct, ShopOrderRecord } from "@/lib/api";
import { ProductImages } from "@/components/product-images";
import { useLocale } from "@/lib/i18n/client";
import { localeTag, shopMoney } from "@/lib/shop-format";
import { button, ghost, input } from "@/app/fournisseur/styles";
import { removeProduct, saveOrderStatus, saveProduct, toggleProduct } from "./actions";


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
  currency,
}: {
  products: AdminShopProduct[];
  orders: ShopOrderRecord[];
  newCount: number;
  currency: string;
}) {
  const text = useAdminText();
  const [editing, setEditing] = useState<AdminShopProduct | null>(null);
  const [creating, setCreating] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [status, setStatus] = useState("");

  const shownProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    return products.filter((item) =>
      `${item.name} ${item.category ?? ""} ${item.sku ?? ""}`.toLowerCase().includes(term),
    );
  }, [products, productSearch]);
  const shownOrders = useMemo(() => {
    const term = orderSearch.trim().toLowerCase();
    return orders.filter(
      (order) =>
        (!status || order.status === status) &&
        `${order.reference} ${order.fullName} ${order.phone} ${order.phone.replace(/\D/g, "")}`
          .toLowerCase()
          .includes(term),
    );
  }, [orders, orderSearch, status]);

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg normal-case">
            {text("boutique/articles")} ({products.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setCreating((value) => !value);
            }}
            className={button}
          >
            {text("boutique/nouvel-article")}
          </button>
        </div>

        {(creating || editing) && (
          <ProductForm
            key={editing?.id ?? "new"}
            product={editing}
            currency={currency}
            onDone={() => {
              setEditing(null);
              setCreating(false);
            }}
          />
        )}

        {products.length > 5 && (
          <input
            type="search"
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            placeholder={text("boutique/chercher-article")}
            aria-label={text("boutique/chercher-article")}
            className={`${input} mt-3 sm:max-w-80`}
          />
        )}

        {products.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {text("boutique/aucun-article")}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {shownProducts.map((product) => (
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
          <h2 className="text-lg normal-case">
            {text("boutique/commandes")} ({orders.length})
          </h2>
          {newCount > 0 && (
            <span className="rounded-md bg-amber-500/15 px-2.5 py-1 text-sm font-semibold text-warn">
              {newCount} {text("boutique/nouvelles")}
            </span>
          )}
        </div>

        {orders.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              type="search"
              value={orderSearch}
              onChange={(event) => setOrderSearch(event.target.value)}
              placeholder={text("boutique/chercher-commande")}
              aria-label={text("boutique/chercher-commande")}
              className={`${input} mt-0 sm:max-w-80`}
            />
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label={text("boutique/statut")}
              className={`${input} mt-0 sm:max-w-56`}
            >
              <option value="">{text("boutique/toutes")}</option>
              {STATUSES.map(([value, label]) => (
                <option key={value} value={value}>
                  {text(label)} ({orders.filter((order) => order.status === value).length})
                </option>
              ))}
            </select>
          </div>
        )}

        {orders.length > 0 && shownOrders.length === 0 && (
          <p className="py-10 text-center text-sm text-muted">{text("boutique/aucun-resultat")}</p>
        )}
        {orders.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {text("boutique/aucune-commande")}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {shownOrders.map((order) => (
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
  const locale = useLocale();
  const [toggleState, toggle, toggling] = useActionState(toggleProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(removeProduct, EMPTY_ACTION_STATE);
  const [confirm, setConfirm] = useState(false);

  return (
    <li className="flex flex-wrap items-center gap-4 p-4">
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt=""
          loading="lazy"
          className={`size-14 shrink-0 rounded-lg bg-surface-2 object-cover ${product.published ? "" : "opacity-50"}`}
        />
      ) : (
        <span aria-hidden className="size-14 shrink-0 rounded-lg bg-surface-2" />
      )}
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold">
          {product.name}
          {!product.published && (
            <span className="ml-2 rounded-md bg-surface-2 px-2 py-0.5 text-[13px] font-medium text-muted">
              {text("boutique/brouillon")}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-sm text-muted">
          <span className="tabular-nums">
            {shopMoney(product.priceCents, product.currency, locale)}
          </span>
          {", "}
          {product.stock === null ? (
            text("boutique/stock-non-suivi")
          ) : product.stock === 0 ? (
            <span className="text-danger">{text("boutique/epuise")}</span>
          ) : (
            `${product.stock} ${text("boutique/en-stock")}`
          )}
        </p>
        {(toggleState.error || removeState.error) && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {toggleState.error ?? removeState.error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {product.published && (
          <a
            href={`/boutique/article/${encodeURIComponent(product.id)}`}
            target="_blank"
            rel="noreferrer"
            className="px-2 text-sm text-muted underline underline-offset-4 hover:text-foreground"
          >
            {text("boutique/voir-site")}
          </a>
        )}
        <button type="button" onClick={onEdit} className={ghost}>
          {text("boutique/modifier")}
        </button>
        <form action={toggle}>
          <input type="hidden" name="id" value={product.id} />
          <input type="hidden" name="published" value={product.published ? "" : "true"} />
          <button type="submit" disabled={toggling} className={ghost}>
            {text(product.published ? "boutique/depublier" : "boutique/publier")}
          </button>
        </form>
        {confirm ? (
          <form action={remove} className="flex gap-2">
            <input type="hidden" name="id" value={product.id} />
            <button
              type="submit"
              disabled={removing}
              className="min-h-11 rounded-lg bg-rose-600 px-3.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {text("boutique/confirmer-suppr")}
            </button>
            <button type="button" onClick={() => setConfirm(false)} className={ghost}>
              {text("boutique/annuler")}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="min-h-11 px-2 text-sm text-danger underline-offset-4 hover:underline"
          >
            {text("boutique/supprimer")}
          </button>
        )}
      </div>
    </li>
  );
}

function ProductForm({
  product,
  currency,
  onDone,
}: {
  product: AdminShopProduct | null;
  /** Devise de la boutique, proposée pour un nouvel article. */
  currency: string;
  onDone: () => void;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveProduct, EMPTY_ACTION_STATE);

  return (
    <form
      onSubmit={(event) => {
        // `onSubmit` : une action vide les champs, même quand elle est refusée.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
      className="mt-3 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
    >
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <label className="block">
        <span className="text-sm font-medium text-muted">{text("boutique/nom")}</span>
        <input name="name" defaultValue={product?.name ?? ""} required className={input} />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-muted">{text("boutique/prix")}</span>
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
        <span className="text-sm font-medium text-muted">{text("boutique/devise")}</span>
        <select name="currency" defaultValue={product?.currency ?? currency} className={input}>
          {["USD", "EUR", "CDF", "XAF", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-medium text-muted">{text("boutique/stock")}</span>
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
        <span className="text-sm font-medium text-muted">{text("boutique/description")}</span>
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
        <span className="text-sm font-medium text-muted">{text("boutique/rayon")}</span>
        <input name="category" defaultValue={product?.category ?? ""} className={input} />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-muted">{text("boutique/reference")}</span>
        <input name="sku" defaultValue={product?.sku ?? ""} className={input} />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-muted">{text("boutique/prix-barre")}</span>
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
        <span className="text-sm font-medium text-muted">{text("boutique/poids")}</span>
        <input
          name="weightGrams"
          type="number"
          min={0}
          defaultValue={product?.weightGrams ?? ""}
          className={input}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-sm font-medium text-muted">{text("boutique/mots-cles")}</span>
        <input name="tags" defaultValue={product?.tags ?? ""} className={input} />
      </label>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="published" defaultChecked={product?.published ?? true} />
        {text("boutique/publier-maintenant")}
      </label>

      {state.error && (
        <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="sm:col-span-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={saving}
          className={button}
        >
          {saving ? text("boutique/enregistrement") : text("boutique/enregistrer")}
        </button>
        <button
          type="button"
          onClick={onDone}
          className={ghost}
        >
          {text("boutique/fermer")}
        </button>
      </div>
    </form>
  );
}

const STATUSES = [
  ["NEW", "boutique/statut-new"],
  ["CONFIRMED", "boutique/statut-confirmed"],
  ["PREPARING", "boutique/statut-preparing"],
  ["READY", "boutique/statut-ready"],
  ["DELIVERED", "boutique/statut-delivered"],
  ["CANCELLED", "boutique/statut-cancelled"],
] as const;

function OrderCard({ order }: { order: ShopOrderRecord }) {
  const text = useAdminText();
  const locale = useLocale();
  const [state, save, saving] = useActionState(saveOrderStatus, EMPTY_ACTION_STATE);
  const deliveryCents =
    order.totalCents - order.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const payment = order.paymentStatus ?? "COD";
  const date = new Date(order.createdAt);

  return (
    <li className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold tabular-nums">{order.reference}</p>
          <p className="mt-0.5 text-sm text-muted">
            {Number.isNaN(date.getTime()) ? "" : `${date.toLocaleString(localeTag(locale), { dateStyle: "medium", timeStyle: "short" })}, `}
            {order.fullName}{" "}
            <a
              href={`tel:${order.phone.replace(/[^\d+]/g, "")}`}
              className="tabular-nums text-foreground underline underline-offset-4"
            >
              {order.phone}
            </a>
          </p>
          <p className="mt-0.5 text-sm text-muted">
            {order.address
              ? text("boutique/livrer-a").replace(
                  "{address}",
                  [order.address, order.city, order.country].filter(Boolean).join(", "),
                )
              : [text("boutique/retrait-bureau"), order.city].filter(Boolean).join(", ")}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-lg font-bold tabular-nums">
            {shopMoney(order.totalCents, order.currency, locale)}
          </p>
          <p
            className={`text-sm ${
              payment === "PAID"
                ? "font-medium text-ok"
                : payment === "COD"
                  ? "text-muted"
                  : "font-medium text-warn"
            }`}
          >
            {text(`boutique/pay-${payment}`)}
          </p>
        </div>
      </div>

      <ul className="mt-3 space-y-1 text-sm">
        {order.lines.map((line) => (
          <li key={line.productId} className="flex justify-between gap-4">
            <span>
              {line.quantity} × {line.name}
            </span>
            <span className="tabular-nums text-muted">
              {shopMoney(line.lineTotalCents, order.currency, locale)}
            </span>
          </li>
        ))}
        {deliveryCents > 0 && (
          <li className="flex justify-between gap-4">
            <span>{text("boutique/livraison")}</span>
            <span className="tabular-nums text-muted">
              {shopMoney(deliveryCents, order.currency, locale)}
            </span>
          </li>
        )}
      </ul>
      {order.note && (
        <p className="mt-3 rounded-lg bg-amber-500/12 px-3 py-2 text-sm">{order.note}</p>
      )}
      <div className="mt-3">
        <PrintLink href="/admin/rapport/commande" params={{ id: order.id }}>
          {text("impression/bon-lien")}
        </PrintLink>
      </div>

      <form
        // Le statut enregistré ailleurs (vendeur, paiement) remet le champ à jour.
        key={`${order.status}-${order.internalNote ?? ""}`}
        action={save}
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="id" value={order.id} />
        <label className="block">
          <span className="text-sm text-muted">{text("boutique/statut")}</span>
          <select name="status" defaultValue={order.status} className={input}>
            {STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {text(label)}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-48 flex-1">
          <span className="text-sm text-muted">{text("boutique/note-interne")}</span>
          <input name="internalNote" defaultValue={order.internalNote ?? ""} className={input} />
        </label>
        <button type="submit" disabled={saving} className={button}>
          {saving ? text("boutique/enregistrement") : text("boutique/enregistrer")}
        </button>
        {state.error && (
          <p role="alert" className="basis-full text-sm text-danger">
            {state.error}
          </p>
        )}
        {state.ok && <p role="status" className="basis-full text-sm text-ok">{state.ok}</p>}
      </form>
    </li>
  );
}
