"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import {
  ALL_FEATURES,
  ApiError,
  removeLogo,
  saveFeatures,
  saveLogo,
  saveSiteSettings,
  type ApiSession,
  type SiteFeatures,
} from "@/lib/api";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";

/** Les droits sont vérifiés par l'API (`settings.manage`). */
async function run(
  work: (session: ApiSession, text: AdminTranslator) => Promise<string>,
): Promise<ActionState> {
  const text = adminText(await currentLocale());
  try {
    const ok = await work(await readSession(), text);
    // Le nom, le logo et les modules changent toutes les pages du site.
    revalidatePath("/", "layout");
    return { error: null, ok };
  } catch (cause) {
    return { error: cause instanceof ApiError ? cause.message : text("change/panne"), ok: null };
  }
}

export async function saveIdentity(_state: ActionState, form: FormData): Promise<ActionState> {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  return run(async (session, text) => {
    if (!field("brandName")) throw new ApiError(text("plateforme/nom-vide"), 400);
    await saveSiteSettings(
      { brandName: field("brandName"), shortName: field("shortName") },
      session,
    );
    return text("plateforme/nom-ok");
  });
}

export async function publishLogo(_state: ActionState, form: FormData): Promise<ActionState> {
  const file = form.get("file");
  return run(async (session, text) => {
    if (form.get("intent") === "remove") {
      await removeLogo(session);
      return text("plateforme/logo-retire");
    }
    if (!(file instanceof File)) throw new ApiError(text("plateforme/logo-illisible"), 400);
    await saveLogo(file, session);
    return text("plateforme/logo-ok");
  });
}

export async function toggleModule(_state: ActionState, form: FormData): Promise<ActionState> {
  const feature = String(form.get("feature") ?? "");
  return run(async (session, text) => {
    if (!(feature in ALL_FEATURES)) throw new ApiError(text("change/panne"), 400);
    await saveFeatures({ [feature as keyof SiteFeatures]: form.get("open") === "1" }, session);
    return "";
  });
}
