"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ShopProduct } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { addToCart, maxQuantity, useCartQuantities } from "@/lib/shop-cart";
import { QuantityStepper } from "./quantity-stepper";

type ShopText = Dictionary["shop"];

/** Quantité, ajout au panier et commande directe, sur la fiche d'un article. */
export function BuyBox({ product, t }: { product: ShopProduct; t: ShopText }) {
  const router = useRouter();
  const inCart = useCartQuantities().get(product.id) ?? 0;
  const left = maxQuantity(product) - inCart;
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const chosen = Math.min(quantity, Math.max(1, left));

  if (!product.available) {
    return (
      <p className="rounded-lg bg-surface-2 px-4 py-3 text-sm font-semibold">{t.outOfStock}</p>
    );
  }

  function add(): boolean {
    const ok = left > 0 && addToCart(product, chosen);
    setNotice(ok ? t.added : t.cartFull);
    setQuantity(1);
    return ok;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <QuantityStepper
          value={chosen}
          max={Math.max(1, left)}
          onChange={setQuantity}
          labels={{ quantity: t.quantity, decrease: t.decrease, increase: t.increase }}
        />
        <button
          type="button"
          onClick={add}
          disabled={left <= 0}
          className="shop-button h-12 min-w-44 flex-1 rounded-lg px-5 text-[15px] font-bold"
        >
          {t.addToCart}
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          // Déjà au panier : on n'en ajoute pas un second par surprise.
          if (inCart > 0 || add()) router.push("/boutique/panier");
        }}
        className="mt-3 h-12 w-full rounded-lg border border-line text-[15px] font-semibold hover:border-foreground"
      >
        {t.buyNow}
      </button>
      <p role="status" className="mt-3 min-h-5 text-sm">
        {inCart > 0 ? (
          <>
            {t.inCart.replace("{count}", String(inCart))}{" "}
            <Link href="/boutique/panier" className="font-semibold underline underline-offset-4">
              {t.viewCart}
            </Link>
          </>
        ) : (
          notice === t.cartFull && notice
        )}
      </p>
    </div>
  );
}
