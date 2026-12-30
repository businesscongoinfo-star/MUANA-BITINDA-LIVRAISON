"use client";

import Link from "next/link";
import type { Locale } from "@mb/shared";
import type { ShopProduct } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { useCart } from "@/lib/shop-cart";
import { shopMoney } from "@/lib/shop-format";

type ShopText = Dictionary["shop"];

/** Bouton « Panier » des pages de la boutique, avec son compteur. */
export function CartLink({ products, t }: { products: ShopProduct[]; t: ShopText }) {
  const { count } = useCart(products);
  return (
    <Link
      href="/boutique/panier"
      className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-semibold hover:border-brand"
    >
      <CartIcon />
      {t.cart}
      {count > 0 && (
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold tabular-nums">
          {count}
        </span>
      )}
    </Link>
  );
}

/**
 * Barre du panier, au bas de l'écran sur téléphone et tablette.
 *
 * Le panier vivait sous tout le catalogue : sur un téléphone, il fallait
 * dépasser le dernier article pour découvrir où commander.
 */
export function CartBar({
  products,
  locale,
  t,
}: {
  products: ShopProduct[];
  locale: Locale;
  t: ShopText;
}) {
  const { groups, count } = useCart(products);
  if (count === 0) return null;
  const total = groups
    .map((group) => shopMoney(group.subtotalCents, group.currency, locale))
    .join(" + ");
  return (
    <div className="cart-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
      <Link
        href="/boutique/panier"
        className="shop-button mx-auto flex h-12 max-w-xl items-center justify-between gap-3 rounded-lg px-4 text-sm font-bold"
      >
        <span className="flex items-center gap-2">
          <CartIcon />
          {t.viewCart} ({count})
        </span>
        <span className="tabular-nums">{total}</span>
      </Link>
    </div>
  );
}

export function CartIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 4h2l2.4 10.4a2 2 0 0 0 2 1.6h7.3a2 2 0 0 0 2-1.6L20 8H6" />
      <circle cx="9.5" cy="19.5" r="1.3" />
      <circle cx="17" cy="19.5" r="1.3" />
    </svg>
  );
}
