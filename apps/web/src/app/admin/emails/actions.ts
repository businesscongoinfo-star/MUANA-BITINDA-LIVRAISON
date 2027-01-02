"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { ApiError, flushMails, resendMail, saveMailSettings, sendTestEmail } from "@/lib/api";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { mailReason } from "@/lib/mail-failure";
import { readSession } from "@/lib/server-api";

/** Les droits sont vérifiés par l'API (`settings.manage`). */
async function run(work: (text: AdminTranslator) => Promise<ActionState>): Promise<ActionState> {
  const text = adminText(await currentLocale());
  let state: ActionState;
  try {
    state = await work(text);
  } catch (cause) {
    state = { error: cause instanceof ApiError ? cause.message : text("emails/panne"), ok: null };
  }
  revalidatePath("/admin/emails");
  revalidatePath("/admin/integrations");
  return state;
}

export async function saveMail(_state: ActionState, form: FormData): Promise<ActionState> {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const disconnect = field("intent") === "disconnect";
  return run(async (text) => {
    const session = await readSession();
    await saveMailSettings(
      disconnect
        ? { disconnect }
        : {
            provider: field("provider"),
            apiKey: field("apiKey"),
            ...(field("provider") === "smtp"
              ? { host: field("host"), port: Number(field("port")), user: field("user") }
              : {}),
            fromName: field("fromName"),
            fromEmail: field("fromEmail"),
            replyTo: field("replyTo"),
            teamEmail: field("teamEmail"),
          },
      session,
    );
    if (disconnect) return { error: null, ok: text("emails/deconnecte") };
    // Les messages qui attendaient un fournisseur partent tout de suite.
    const { sent } = await flushMails(session);
    return {
      error: null,
      ok: sent > 0 ? `${text("emails/enregistre")} ${text("emails/partis")} ${sent}.` : text("emails/enregistre"),
    };
  });
}

export async function testMail(_state: ActionState, form: FormData): Promise<ActionState> {
  return run(async (text) => {
    const to = String(form.get("to") ?? "").trim();
    const result = await sendTestEmail(to, await readSession());
    if (result.sent && result.reason !== "sandbox_recipient") {
      return { error: null, ok: `${text("emails/test-ok")} ${to}.` };
    }
    return { error: mailReason(text, result), ok: null };
  });
}

export async function flushQueue(): Promise<ActionState> {
  return run(async (text) => {
    const { sent, waiting } = await flushMails(await readSession());
    return {
      error: null,
      ok: `${text("emails/partis")} ${sent}. ${text("emails/restent")} ${waiting}.`,
    };
  });
}

export async function resend(_state: ActionState, form: FormData): Promise<ActionState> {
  return run(async (text) => {
    const { status, error } = await resendMail(String(form.get("id") ?? ""), await readSession());
    return status === "SENT"
      ? { error: null, ok: text("emails/renvoye") }
      : { error: error ?? text("emails/panne"), ok: null };
  });
}
