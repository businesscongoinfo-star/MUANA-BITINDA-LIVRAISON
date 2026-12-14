"use server";

import { revalidatePath } from "next/cache";
import { API_URL, apiFetch } from "@/lib/api";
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
    const response = await apiFetch(`${API_URL}${path}`, {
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
    category: text(formData.get("category")),
    tags: text(formData.get("tags")),
    // Prix barré : vide = aucun. Un prix barré inférieur au prix de vente est
    // refusé par l'API, qui le juge incohérent.
    compareAtCents: (() => {
      const raw = text(formData.get("compareAt"));
      return raw === "" ? null : parsePriceToCents(raw);
    })(),
    weightGrams: (() => {
      const raw = text(formData.get("weightGrams"));
      return raw === "" ? null : Math.max(0, Number.parseInt(raw, 10) || 0);
    })(),
    // Galerie : liste JSON de la première photo suivante. Le champ
    // `imageUrl` porte la photo principale, choisie dans le sélecteur.
    images: (() => {
      const raw = text(formData.get("images"));
      if (!raw) return [];
      try {
        const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((url) => typeof url === "string") : [];
      } catch {
        return [];
      }
    })(),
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

/**
 * Réglages de la boutique : horaires, frais, paiement, accroche.
 *
 * Un champ vidé efface la valeur ; un champ absent garde l'ancienne. C'est
 * l'API qui applique cette règle, l'action se contente de transmettre ce qui
 * a changé.
 */
export async function saveShopSettings(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const body: Record<string, unknown> = {
    enabled: formData.get("enabled") === "on",
    tagline: text(formData.get("tagline")),
    intro: text(formData.get("intro")),
    defaultCurrency: text(formData.get("defaultCurrency")) || "USD",
    deliveryFeeCents: parsePriceToCents(text(formData.get("deliveryFee"))) ?? 0,
    freeDeliveryFromCents: parsePriceToCents(text(formData.get("freeDeliveryFrom"))) ?? 0,
    pickupInfo: text(formData.get("pickupInfo")),
    preparationDelay: text(formData.get("preparationDelay")),
    pickupHours: text(formData.get("pickupHours")),
    confirmationMessage: text(formData.get("confirmationMessage")),
    whatsapp: text(formData.get("whatsapp")),
    email: text(formData.get("email")),
    terms: text(formData.get("terms")),
    // Le paiement en ligne n'est pas branché : la case peut être cochée, elle
    // ne déclenche encore aucun encaissement.
    onlinePaymentEnabled: formData.get("onlinePaymentEnabled") === "on",
    paymentNote: text(formData.get("paymentNote")),
  };

  const cleaned = Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== "" && value !== undefined),
  );

  const state = await send("/shop/admin/settings", "PATCH", cleaned);
  if (!state.error) revalidatePath("/boutique");
  return state;
}

/** Rattache un membre du personnel à la boutique, avec ses droits. */
export async function addShopStaff(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const memberId = text(formData.get("memberId"));
  if (!memberId) return { error: "Choisissez un membre de l’équipe.", ok: null };

  return send("/shop/admin/staff", "POST", {
    memberId,
    role: text(formData.get("role")) || "PREPARER",
    canManageProducts: formData.get("canManageProducts") === "on",
    canManageOrders: formData.get("canManageOrders") === "on",
    canManageSettings: formData.get("canManageSettings") === "on",
    note: text(formData.get("note")),
  });
}

export async function updateShopStaff(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: null, ok: null };

  return send(`/shop/admin/staff/${id}`, "PATCH", {
    role: text(formData.get("role")) || undefined,
    canManageProducts: formData.get("canManageProducts") === "on",
    canManageOrders: formData.get("canManageOrders") === "on",
    canManageSettings: formData.get("canManageSettings") === "on",
    active: text(formData.get("active")) === "true",
  });
}

export async function removeShopStaff(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: null, ok: null };
  return send(`/shop/admin/staff/${id}`, "DELETE");
}

/** Enregistre les identifiants d'une plateforme (réseaux, Shopify…). */
export async function saveShopChannel(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const channel = text(formData.get("channel"));
  if (!channel) return { error: null, ok: null };

  const token = text(formData.get("token"));
  return send("/shop/admin/channels", "POST", {
    channel,
    shopId: text(formData.get("shopId")),
    feedUrl: text(formData.get("feedUrl")),
    // Un jeton vide n'est pas envoyé : l'ancien est conservé, pour ne pas
    // l'effacer par mégarde en rouvrant le formulaire. Une case dédiée permet
    // de le supprimer volontairement.
    ...(formData.get("clearToken") === "on" ? { token: "" } : token ? { token } : {}),
    accountName: text(formData.get("accountName")),
    note: text(formData.get("note")),
    enabled: formData.get("enabled") === "on",
  });
}

/** Vérifie la configuration d'une plateforme (sans appel sortant). */
export async function testShopChannel(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const channel = text(formData.get("channel"));
  if (!channel) return { error: null, ok: null };
  return send(`/shop/admin/channels/${channel}/test`, "POST");
}
