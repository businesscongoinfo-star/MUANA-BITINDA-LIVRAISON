"use server";

import { revalidatePath } from "next/cache";
import { API_URL } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import { readSession } from "@/lib/server-api";

/**
 * Espace fournisseur.
 *
 * Les appels passent par `/shop/vendor/*`, où la boutique est retrouvée par le
 * **compte connecté** : aucun identifiant de boutique ne vient du formulaire.
 * Un fournisseur ne peut donc agir que sur la sienne, même en modifiant la
 * page dans son navigateur.
 */

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function parsePriceToCents(raw: string): number | null {
  const normalised = raw.replace(/\s/g, "").replace(",", ".");
  if (!normalised) return null;
  const value = Number(normalised);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

async function send(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: Record<string, unknown>,
): Promise<ActionState> {
  const session = await readSession();
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(session.token ? { authorization: `Bearer ${session.token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const message = Array.isArray(payload?.message)
        ? payload.message.join(" · ")
        : (payload?.message ?? `Erreur ${response.status}`);
      return { error: message, ok: null };
    }

    revalidatePath("/fournisseur");
    revalidatePath("/boutique");
    return { error: null, ok: "Enregistré." };
  } catch {
    return { error: "L’API ne répond pas : rien n’a été enregistré. Réessayez.", ok: null };
  }
}

/** Ouvre la boutique du compte connecté. */
export async function createVendor(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const name = text(formData.get("name"));
  const slug = text(formData.get("slug"));
  if (name.length < 2) return { error: "Donnez un nom à votre boutique.", ok: null };
  if (slug.length < 2) return { error: "Choisissez une adresse de boutique.", ok: null };

  return send("/shop/vendor", "POST", {
    name,
    slug,
    city: text(formData.get("city")) || undefined,
    country: text(formData.get("country")) || undefined,
    phone: text(formData.get("phone")) || undefined,
    contactName: text(formData.get("contactName")) || undefined,
    description: text(formData.get("description")) || undefined,
    currency: text(formData.get("currency")) || undefined,
  });
}

/** Réglages de sa propre boutique : jamais le statut ni la commission. */
export async function saveVendorShop(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return send("/shop/vendor", "PATCH", {
    name: text(formData.get("name")) || undefined,
    description: text(formData.get("description")),
    city: text(formData.get("city")),
    country: text(formData.get("country")),
    phone: text(formData.get("phone")),
    contactName: text(formData.get("contactName")),
    email: text(formData.get("email")),
    pickupInfo: text(formData.get("pickupInfo")),
    open: formData.get("open") === "on",
  });
}

export async function saveVendorProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const name = text(formData.get("name"));
  if (name.length < 2) return { error: "Donnez un nom à l'article.", ok: null };

  const priceCents = parsePriceToCents(text(formData.get("price")));
  if (priceCents === null) return { error: "Indiquez un prix valide, par exemple 12,50.", ok: null };

  const stockRaw = text(formData.get("stock"));
  const stock = stockRaw === "" ? null : Number.parseInt(stockRaw, 10);
  if (stock !== null && (!Number.isFinite(stock) || stock < 0)) {
    return { error: "Le stock doit être un nombre entier positif.", ok: null };
  }

  const body: Record<string, unknown> = {
    name,
    description: text(formData.get("description")) || undefined,
    priceCents,
    currency: text(formData.get("currency")) || "USD",
    category: text(formData.get("category")) || undefined,
    imageUrl: text(formData.get("imageUrl")) || undefined,
    stock,
    published: formData.get("published") === "on",
  };

  return send(
    id ? `/shop/vendor/products/${encodeURIComponent(id)}` : "/shop/vendor/products",
    id ? "PATCH" : "POST",
    body,
  );
}

export async function deleteVendorProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Article inconnu.", ok: null };
  return send(`/shop/vendor/products/${encodeURIComponent(id)}`, "DELETE");
}

/** Avancement d'une part de commande : à préparer / en préparation / prête. */
export async function setVendorOrderStatus(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const status = text(formData.get("status"));
  if (!id || !["NEW", "PREPARING", "READY"].includes(status)) {
    return { error: "Demande invalide.", ok: null };
  }
  return send(`/shop/vendor/orders/${encodeURIComponent(id)}`, "PATCH", { status });
}
