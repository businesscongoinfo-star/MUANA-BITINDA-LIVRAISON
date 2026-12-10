"use server";

import { revalidatePath } from "next/cache";
import { API_URL } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import { readSession } from "@/lib/server-api";

/**
 * Gestion de la boutique depuis l'administration.
 *
 * Les appels passent par `/api/shop/admin/*`, réservé à `settings.manage` :
 * publier un article relève du même niveau de confiance que changer le nom de
 * la marque. Le message d'erreur de l'API est repris tel quel — un refus
 * (« prix manquant », « article introuvable ») doit être lisible par l'équipe.
 */

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Un prix saisi en « 12,50 » ou « 12.50 » devient 1250 centimes. */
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

    revalidatePath("/admin/boutique");
    revalidatePath("/boutique");
    return { error: null, ok: "Enregistré." };
  } catch {
    return {
      error:
        "L’API ne répond pas : l’article n’a pas été enregistré. Réessayez quand la connexion revient.",
      ok: null,
    };
  }
}

export async function saveProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const name = text(formData.get("name"));
  if (name.length < 2) return { error: "Donnez un nom à l’article.", ok: null };

  const priceCents = parsePriceToCents(text(formData.get("price")));
  if (priceCents === null) {
    return { error: "Indiquez un prix valide, par exemple 12,50.", ok: null };
  }

  const stockRaw = text(formData.get("stock"));
  const body: Record<string, unknown> = {
    name,
    priceCents,
    currency: text(formData.get("currency")) || "USD",
    description: text(formData.get("description")),
    imageUrl: text(formData.get("imageUrl")),
    sku: text(formData.get("sku")),
    // Champ vide = stock non suivi (service, précommande), pas « zéro ».
    stock: stockRaw === "" ? null : Math.max(0, Number.parseInt(stockRaw, 10) || 0),
    published: formData.get("published") === "on",
    sortOrder: Number.parseInt(text(formData.get("sortOrder")) || "0", 10) || 0,
  };

  return send(
    id ? `/shop/admin/products/${id}` : "/shop/admin/products",
    id ? "PATCH" : "POST",
    body,
  );
}

export async function toggleProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: null, ok: null };
  return send(`/shop/admin/products/${id}`, "PATCH", {
    published: text(formData.get("published")) === "true",
  });
}

export async function removeProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: null, ok: null };
  return send(`/shop/admin/products/${id}`, "DELETE");
}

export async function saveOrderStatus(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: null, ok: null };
  return send(`/shop/admin/orders/${id}`, "PATCH", {
    status: text(formData.get("status")) || undefined,
    internalNote: text(formData.get("internalNote")),
  });
}
