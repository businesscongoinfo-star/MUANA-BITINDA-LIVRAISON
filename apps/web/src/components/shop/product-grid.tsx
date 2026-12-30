"use client";

import type { Locale } from "@mb/shared";
import type { ShopProduct } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { useCartQuantities } from "@/lib/shop-cart";
import { ProductCard } from "./product-card";

/** Grille d'articles reliée au panier. */
export function ProductGrid({
  products,
  locale,
  t,
  showVendor = true,
}: {
  products: ShopProduct[];
  locale: Locale;
  t: Dictionary["shop"];
  showVendor?: boolean;
}) {
  const quantities = useCartQuantities();
  return (
    <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard
            product={product}
            locale={locale}
            t={t}
            inCart={quantities.get(product.id) ?? 0}
            showVendor={showVendor}
          />
        </li>
      ))}
    </ul>
  );
}
