"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@mb/shared";
import type { ShopProduct } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { IconCheck } from "@/components/icons";
import { addToCart, maxQuantity } from "@/lib/shop-cart";
import { discountOf, productPhotos, shopMoney } from "@/lib/shop-format";
import { ProductImage } from "./product-image";

type ShopText = Dictionary["shop"];

/**
 * Un article dans une grille.
 *
 * Toute la carte mène à la fiche (le lien du titre est étendu) ; seul le bouton
 * d'ajout reste au-dessus. Le nom et le prix se lisent avant tout le reste.
 */
export function ProductCard({
  product,
  locale,
  t,
  inCart = 0,
  showVendor = true,
}: {
  product: ShopProduct;
  locale: Locale;
  t: ShopText;
  inCart?: number;
  showVendor?: boolean;
}) {
  const [added, setAdded] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const discount = discountOf(product);
  const [cover] = productPhotos(product);
  const full = inCart >= maxQuantity(product);

  function add() {
    if (!addToCart(product)) return;
    setAdded(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAdded(false), 1400);
  }

  return (
    <article className="group relative flex h-full flex-col">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
        <ProductImage src={cover} />
        {discount !== null && (
          <span className="absolute left-2 top-2 rounded-md bg-accent px-2 py-1 text-xs font-bold text-[#141a05]">
            {t.discount.replace("{count}", String(discount))}
          </span>
        )}
        {!product.available && (
          <span className="absolute inset-x-0 bottom-0 bg-[#101416]/85 py-2 text-center text-sm font-semibold text-white">
            {t.outOfStock}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-3">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">
          <Link
            href={`/boutique/article/${encodeURIComponent(product.id)}`}
            className="after:absolute after:inset-0 after:rounded-xl group-hover:underline group-hover:underline-offset-2"
          >
            {product.name}
          </Link>
        </h3>
        {showVendor && product.vendorName && (
          <p className="mt-0.5 truncate text-[13px] text-muted">{product.vendorName}</p>
        )}
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-bold">
            {shopMoney(product.priceCents, product.currency, locale)}
          </span>
          {discount !== null && (
            <s className="text-[13px] text-muted">
              <span className="sr-only">{t.priceBefore} </span>
              {shopMoney(product.compareAtCents ?? 0, product.currency, locale)}
            </s>
          )}
        </p>
        {product.available && product.stock !== null && product.stock <= 5 && (
          <p className="mt-0.5 text-[13px] text-warn">
            {t.lowStock.replace("{count}", String(product.stock))}
          </p>
        )}

        <div className="mt-auto pt-3">
          <button
            type="button"
            onClick={add}
            disabled={!product.available || full}
            aria-label={`${t.addToCart} : ${product.name}`}
            className="relative z-10 flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface text-sm font-semibold transition-colors hover:border-brand hover:bg-brand hover:text-[#08130c] disabled:cursor-not-allowed disabled:border-line disabled:bg-transparent disabled:text-muted"
          >
            {added ? (
              <>
                <IconCheck className="size-4" />
                {t.added}
              </>
            ) : inCart > 0 ? (
              `${t.add} (${inCart})`
            ) : (
              t.add
            )}
          </button>
        </div>
      </div>
      <span role="status" className="sr-only">
        {added ? `${t.added} : ${product.name}` : ""}
      </span>
    </article>
  );
}
