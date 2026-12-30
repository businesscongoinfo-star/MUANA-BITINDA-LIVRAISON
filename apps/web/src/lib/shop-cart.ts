"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { ShopProduct } from "@/lib/api";

/**
 * Panier de la boutique, conservé dans le navigateur.
 *
 * On n'enregistre **que des identifiants et des quantités** : nom, prix et
 * stock sont relus dans le catalogue à chaque affichage. Un panier rouvert
 * trois jours plus tard montre donc le prix du jour, pas celui de la veille —
 * et le serveur recalcule de toute façon le total à la commande.
 */
const CART_KEY = "mb_shop_cart_v1";
const CHANGE = "mb:shop-cart";
/** Même plafond que le serveur : 50 articles différents par commande. */
const MAX_LINES = 50;
const MAX_QUANTITY = 999;

type Entry = { id: string; quantity: number };

const EMPTY: Entry[] = [];
let cacheRaw: string | null = null;
let cache: Entry[] = EMPTY;
/** Panier de secours quand le stockage est refusé (navigation privée). */
let memory: string | null = null;

function read(): Entry[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(CART_KEY) ?? memory;
  } catch {
    raw = memory;
  }
  // Même référence tant que rien n'a changé : `useSyncExternalStore` l'exige.
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed)
      ? parsed.filter(
          (item): item is Entry =>
            typeof item?.id === "string" && Number.isInteger(item?.quantity) && item.quantity > 0,
        )
      : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(entries: Entry[]): void {
  const raw = JSON.stringify(entries);
  memory = null;
  try {
    window.localStorage.setItem(CART_KEY, raw);
  } catch {
    memory = raw;
  }
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGE, callback);
  // `storage` : le panier modifié dans un autre onglet.
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener("storage", callback);
  };
}

/** Quantité maximale commandable d'un article. */
export function maxQuantity(product: Pick<ShopProduct, "stock">): number {
  return Math.min(product.stock ?? MAX_QUANTITY, MAX_QUANTITY);
}

/** Ajoute au panier. Renvoie `false` si le panier est plein. */
export function addToCart(product: ShopProduct, quantity = 1): boolean {
  const entries = read();
  const found = entries.find((entry) => entry.id === product.id);
  if (!found && entries.length >= MAX_LINES) return false;
  const next = Math.min((found?.quantity ?? 0) + quantity, maxQuantity(product));
  if (next <= 0) return false;
  write(
    found
      ? entries.map((entry) => (entry.id === product.id ? { ...entry, quantity: next } : entry))
      : [...entries, { id: product.id, quantity: next }],
  );
  return true;
}

export function setCartQuantity(id: string, quantity: number): void {
  const next = Math.min(Math.max(0, Math.trunc(quantity) || 0), MAX_QUANTITY);
  write(
    read()
      .map((entry) => (entry.id === id ? { ...entry, quantity: next } : entry))
      .filter((entry) => entry.quantity > 0),
  );
}

export function removeFromCart(ids: string[]): void {
  const gone = new Set(ids);
  write(read().filter((entry) => !gone.has(entry.id)));
}

/** Remet des articles au panier (commande hors ligne finalement refusée). */
export function restoreToCart(lines: { productId: string; quantity: number }[]): void {
  const entries = [...read()];
  for (const line of lines) {
    if (!entries.some((entry) => entry.id === line.productId)) {
      entries.push({ id: line.productId, quantity: line.quantity });
    }
  }
  write(entries.slice(0, MAX_LINES));
}

export type CartLine = { product: ShopProduct; quantity: number };
export type CartGroup = {
  currency: string;
  lines: CartLine[];
  count: number;
  subtotalCents: number;
};

/** Quantités par article, pour les pastilles du catalogue. */
export function useCartQuantities(): Map<string, number> {
  const entries = useSyncExternalStore(subscribe, read, () => EMPTY);
  return useMemo(() => new Map(entries.map((entry) => [entry.id, entry.quantity])), [entries]);
}

/**
 * Panier résolu sur le catalogue du jour.
 *
 * `groups` sépare les devises : le serveur refuse une commande qui en mélange
 * deux, faute de taux de change convenu. L'écran les présente donc comme deux
 * commandes, au lieu de laisser le client buter sur le refus à la fin.
 */
export function useCart(products: ShopProduct[]) {
  const entries = useSyncExternalStore(subscribe, read, () => EMPTY);
  return useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    const groups: CartGroup[] = [];
    const missing: string[] = [];
    let count = 0;

    for (const entry of entries) {
      const product = byId.get(entry.id);
      if (!product || !product.available) {
        missing.push(entry.id);
        continue;
      }
      const quantity = Math.min(entry.quantity, maxQuantity(product));
      if (quantity <= 0) {
        missing.push(entry.id);
        continue;
      }
      let group = groups.find((item) => item.currency === product.currency);
      if (!group) {
        group = { currency: product.currency, lines: [], count: 0, subtotalCents: 0 };
        groups.push(group);
      }
      group.lines.push({ product, quantity });
      group.count += quantity;
      group.subtotalCents += product.priceCents * quantity;
      count += quantity;
    }

    return {
      groups,
      count,
      // Catalogue illisible : rien n'est « retiré de la vente », on ne sait pas.
      missing: products.length > 0 ? missing : [],
    };
  }, [entries, products]);
}
