"use client";

import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { StockLevel } from "@/components/moto/stock";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Product } from "@/lib/moto/types";
import { Field } from "../../people-tools";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Stock d'un e-commerçant, tenu par l'équipe. */
export function StockBoard({ merchantId, products, currency }: { merchantId: string; products: Product[]; currency: string }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [adding, setAdding] = useState(false);
  return (
    <div className="mt-3 space-y-4">
      {products.length === 0 ? (
        <p className={`${card} p-5 text-[15px] text-muted`}>{t("stock-empty")}</p>
      ) : (
        <ul className={`${card} divide-y divide-line`}>
          {products.map((product) => <ProductRow key={product.id} product={product} currency={currency} />)}
        </ul>
      )}
      {adding ? (
        <form
          className={`${card} p-5`}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const answer = await send(`team/merchants/${merchantId}/products`, {
              body: {
                name: text(form, "name"),
                sku: text(form, "sku") || null,
                price: Number(text(form, "price") || 0),
                quantity: Number(text(form, "quantity") || 0),
                alertAt: Number(text(form, "alertAt") || 0),
              },
            });
            if (answer) setAdding(false);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="name" label={t("product")} required minLength={2} maxLength={160} />
            <Field name="sku" label={t("sku")} maxLength={60} />
            <Field name="price" type="number" label={t("sale-price", { currency })} min={0} step="any" inputMode="decimal" />
            <Field name="quantity" type="number" label={t("first-quantity")} min={0} step={1} inputMode="numeric" />
            <Field name="alertAt" type="number" label={t("alert-at")} min={0} step={1} inputMode="numeric" />
          </div>
          {feedback && <div className="mt-4"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>{t("add-product")}</button>
            <button type="button" onClick={() => setAdding(false)} className={ghost}>{t("back")}</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={ghost}>{t("add-product")}</button>
      )}
    </div>
  );
}

function ProductRow({ product, currency }: { product: Product; currency: string }) {
  const { t, money } = useMoto();
  const { busy, feedback, send } = useSend();
  const [open, setOpen] = useState<"move" | "edit" | null>(null);
  const [type, setType] = useState<"IN" | "OUT" | "ADJUST">("IN");
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-[15px] font-semibold">{product.name}{!product.active && <span className="font-normal text-muted"> ({t("retired")})</span>}</p>
          <p className="text-sm text-muted">{[product.sku, product.price > 0 ? money(product.price, currency) : null].filter(Boolean).join(", ")}</p>
        </div>
        <StockLevel product={product} t={t} />
        <div className="flex gap-2">
          <button type="button" aria-expanded={open === "move"} onClick={() => setOpen(open === "move" ? null : "move")} className={ghost}>{t("in-out")}</button>
          <button type="button" aria-expanded={open === "edit"} onClick={() => setOpen(open === "edit" ? null : "edit")} className={ghost}>{t("edit")}</button>
        </div>
      </div>
      {open === "move" && (
        <form
          className="mt-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.5fr)_auto]"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const answer = await send(`team/products/${product.id}/movements`, {
              body: { type, quantity: Number(text(form, "quantity")), note: text(form, "note") || null },
            });
            if (answer) setOpen(null);
          }}
        >
          <label>
            <span className={fieldLabel}>{t("movement")}</span>
            <select value={type} onChange={(event) => setType(event.target.value as typeof type)} className={input}>
              {(["IN", "OUT", "ADJUST"] as const).map((item) => <option key={item} value={item}>{t(`move-${item}` as MotoKey)}</option>)}
            </select>
          </label>
          <Field name="quantity" type="number" label={t(type === "ADJUST" ? "counted" : "quantity")} required min={type === "ADJUST" ? 0 : 1} step={1} inputMode="numeric" />
          <Field name="note" label={t("note")} maxLength={300} />
          <button type="submit" disabled={busy} className={button}>{t("save")}</button>
        </form>
      )}
      {open === "edit" && (
        <form
          className="mt-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const answer = await send(`team/products/${product.id}`, {
              method: "PATCH",
              body: {
                name: text(form, "name"),
                sku: text(form, "sku") || null,
                price: Number(text(form, "price") || 0),
                alertAt: Number(text(form, "alertAt") || 0),
                active: form.get("active") === "on",
              },
            });
            if (answer) setOpen(null);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="name" label={t("product")} required minLength={2} maxLength={160} defaultValue={product.name} />
            <Field name="sku" label={t("sku")} maxLength={60} defaultValue={product.sku ?? ""} />
            <Field name="price" type="number" label={t("sale-price", { currency })} min={0} step="any" defaultValue={product.price} />
            <Field name="alertAt" type="number" label={t("alert-at")} min={0} step={1} defaultValue={product.alertAt} />
            <label className="flex min-h-11 items-center gap-3 text-[15px]">
              <input type="checkbox" name="active" defaultChecked={product.active} className="size-5 accent-[var(--brand)]" />
              {t("product-active")}
            </label>
          </div>
          <button type="submit" disabled={busy} className={`${button} mt-4`}>{t("save")}</button>
        </form>
      )}
      {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
    </li>
  );
}
