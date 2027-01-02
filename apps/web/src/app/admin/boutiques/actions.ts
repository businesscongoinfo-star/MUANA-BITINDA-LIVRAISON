"use server";

import { revalidatePath } from "next/cache";
import { API_URL, apiFetch } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import { readSession } from "@/lib/server-api";

/**
 * Décisions sur les boutiques fournisseurs.
 *
 * Deux actions seulement, mais ce sont les plus sensibles de la place de
 * marché : valider une boutique la rend visible (et donc vendable), fixer une
 * commission engage un contrat. Les deux passent par l'API, qui seule connaît
 * le compte connecté et vérifie `settings.manage`.
 */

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

    revalidatePath("/admin/boutiques");
    revalidatePath("/boutique");
    return { error: null, ok: "Enregistré." };
  } catch {
    return { error: "L’API ne répond pas : la décision n’a pas été enregistrée.", ok: null };
  }
}

/** Un pourcentage saisi (« 5 », « 7,5 ») devient des points de base. */
function parsePercentToBps(raw: string): number | null {
  const normalised = raw.replace(/\s/g, "").replace(",", ".");
  if (!normalised) return null;
  const value = Number(normalised);
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return Math.round(value * 100);
}

export async function reviewVendorShop(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  if (!id) return { error: "Boutique inconnue.", ok: null };
  if (!["PENDING", "ACTIVE", "SUSPENDED"].includes(status)) {
    return { error: "Statut inconnu.", ok: null };
  }

  const raw = String(formData.get("commission") ?? "").trim();
  const commissionBps = raw ? parsePercentToBps(raw) : undefined;
  if (raw && commissionBps === null) {
    return { error: "Indiquez une commission entre 0 et 100 %.", ok: null };
  }

  const note = String(formData.get("note") ?? "").trim();
  return send(`/shop/vendors/${encodeURIComponent(id)}`, "PATCH", {
    status,
    ...(commissionBps === undefined ? {} : { commissionBps }),
    ...(note ? { note } : {}),
  });
}

/** Refusé par l'API dès qu'une commande concerne la boutique. */
export async function deleteVendorShop(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "").trim();
  return send(`/shop/vendors/${encodeURIComponent(id)}`, "DELETE");
}

export async function saveMarketplaceSettings(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const autoApprove = formData.get("autoApprove") === "on";
  const raw = String(formData.get("defaultCommission") ?? "").trim();
  const defaultCommissionBps = raw ? parsePercentToBps(raw) : undefined;
  if (raw && defaultCommissionBps === null) {
    return { error: "Indiquez un taux entre 0 et 100 %.", ok: null };
  }

  return send("/shop/vendors/settings", "PATCH", {
    autoApprove,
    ...(defaultCommissionBps === undefined ? {} : { defaultCommissionBps }),
  });
}
