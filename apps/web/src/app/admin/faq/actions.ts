"use server";

import { revalidatePath } from "next/cache";
import { API_URL, apiFetch } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import { readSession } from "@/lib/server-api";

/**
 * Gestion des questions fréquentes.
 *
 * L'API expose `/api/catalog/faq` (réservé à `settings.manage`). On passe par
 * `fetch` direct plutôt que par un client générique : les trois opérations sont
 * simples et le message d'erreur renvoyé par le serveur est repris tel quel.
 *
 * Retirer une question la **désactive** (`DELETE` côté API) : elle disparaît du
 * site mais reste récupérable, ce qui évite de la réécrire après une erreur.
 */

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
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
    return { error: null, ok: "Enregistré." };
  } catch {
    return {
      error: "L'API n'a pas répondu : la modification n'a pas été enregistrée.",
      ok: null,
    };
  }
}

export async function saveFaq(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const question = text(formData.get("question"));
  const answer = text(formData.get("answer"));
  const category = text(formData.get("category")) || "general";
  const orderText = text(formData.get("order"));
  const order = orderText ? Number(orderText) : undefined;

  if (!question || question.length < 3) {
    return { error: "La question est trop courte.", ok: null };
  }
  if (!answer || answer.length < 3) {
    return { error: "La réponse est trop courte.", ok: null };
  }
  if (order !== undefined && (!Number.isInteger(order) || order < 0)) {
    return { error: "L'ordre doit être un nombre entier positif.", ok: null };
  }

  const payload = { question, answer, category, order };
  const result = id
    ? await send(`/catalog/faq/${id}`, "PATCH", payload)
    : await send("/catalog/faq", "POST", payload);

  if (result.error) return result;

  revalidatePath("/admin/faq");
  revalidatePath("/");
  revalidatePath("/aide");
  return { error: null, ok: id ? "Question modifiée." : "Question ajoutée." };
}

export async function toggleFaq(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const active = text(formData.get("active")) === "true";
  if (!id) return { error: "Question introuvable.", ok: null };

  const result = await send(`/catalog/faq/${id}`, "PATCH", { isActive: active });
  if (result.error) return result;

  revalidatePath("/admin/faq");
  revalidatePath("/");
  revalidatePath("/aide");
  return {
    error: null,
    ok: active ? "Question republiée." : "Question retirée du site.",
  };
}
