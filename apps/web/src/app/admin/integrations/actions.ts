"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import {
  ApiError,
  saveGateway,
  saveIntegrationsApi,
  sendTestSms,
  testGateway,
  type ApiSession,
} from "@/lib/api";
import { dateLocale } from "@/lib/i18n";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Les droits sont vérifiés par l'API ; ses refus s'affichent tels quels. */
async function run(
  work: (session: ApiSession, text: AdminTranslator) => Promise<ActionState>,
): Promise<ActionState> {
  const text = adminText(await currentLocale());
  let state: ActionState;
  try {
    state = await work(await readSession(), text);
  } catch (cause) {
    state = { error: cause instanceof ApiError ? cause.message : text("change/panne"), ok: null };
  }
  revalidatePath("/admin/integrations");
  return state;
}

export async function saveGatewayKeys(_state: ActionState, form: FormData): Promise<ActionState> {
  return run(async (session, text) => {
    if (field(form, "intent") === "disconnect") {
      await saveGateway({ disconnect: true }, session);
      return { error: null, ok: text("passerelles/effacees") };
    }
    const enabled = form.get("enabled") === "on";
    await saveGateway(
      {
        enabled,
        apiKey: field(form, "apiKey") || undefined,
        webhookSecret: field(form, "webhookSecret") || undefined,
      },
      session,
    );
    return {
      error: null,
      ok: text(enabled ? "passerelles/enregistre" : "passerelles/enregistre-coupe"),
    };
  });
}

export async function checkGateway(): Promise<ActionState> {
  const locale = await currentLocale();
  return run(async (session, text) => {
    const { result, balance } = await testGateway(session);
    if (result !== "ok") {
      return { error: text(result === "refused" ? "passerelles/refusee" : "passerelles/muette"), ok: null };
    }
    const amount = new Intl.NumberFormat(dateLocale(locale)).format(balance ?? 0);
    return { error: null, ok: `${text("passerelles/verifiee")} ${amount} FCFA.` };
  });
}

export async function saveSms(_state: ActionState, form: FormData): Promise<ActionState> {
  return run(async (session, text) => {
    await saveIntegrationsApi(
      {
        sms: {
          enabled: form.get("smsEnabled") === "on",
          provider: field(form, "smsProvider") || undefined,
          accountSid: field(form, "smsSid") || undefined,
          authToken: field(form, "smsToken") || undefined,
          from: field(form, "smsFrom") || undefined,
        },
      },
      session,
    );
    return { error: null, ok: text("integrations/msg-ok") };
  });
}

/** SMS de test : la réponse du fournisseur s'affiche telle quelle. */
export async function testSms(_state: ActionState, form: FormData): Promise<ActionState> {
  return run(async (session, text) => {
    const result = await sendTestSms(field(form, "to"), session);
    return result.status === "sent"
      ? { error: null, ok: `${text("integrations/test-ok")} ${result.to}.` }
      : { error: result.error ?? text("integrations/test-rien"), ok: null };
  });
}
