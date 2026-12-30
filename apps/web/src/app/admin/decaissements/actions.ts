"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { ApiError, postPayout } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { payoutBody } from "@/lib/payout-form";
import { readSession } from "@/lib/server-api";

/** Les droits sont vérifiés par l'API (`finance.manage`, hors administrateur pays). */
async function run(
  path: string,
  body: Record<string, unknown>,
  done: "decaissement/fait" | "decaissement/prepare",
): Promise<ActionState> {
  const text = adminText(await currentLocale());
  let state: ActionState;
  try {
    await postPayout(path, body, await readSession());
    state = { error: null, ok: text(done) };
  } catch (cause) {
    state = {
      error: cause instanceof ApiError ? cause.message : text("decaissement/panne"),
      ok: null,
    };
  }
  // Même après une erreur : l'état affiché a pu changer entre-temps.
  revalidatePath("/admin/decaissements");
  return state;
}

export async function preparePayout(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reason = String(formData.get("reason") ?? "").trim();
  return run("", { ...payoutBody(formData), reason }, "decaissement/prepare");
}

export async function decidePayout(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = encodeURIComponent(String(formData.get("id") ?? ""));
  const step = String(formData.get("step") ?? "");
  if (!id || !["send", "settle", "check", "refuse"].includes(step)) return { error: null, ok: null };
  const note = String(formData.get("note") ?? "").trim();
  const reference = String(formData.get("reference") ?? "").trim();
  const body = step === "refuse" ? { note } : step === "settle" ? { reference } : {};
  return run(`${id}/${step}`, body, "decaissement/fait");
}
