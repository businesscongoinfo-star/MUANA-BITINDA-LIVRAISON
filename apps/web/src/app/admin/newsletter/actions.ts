"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import {
  announceCampaign,
  ApiError,
  deleteCampaign,
  previewNewsletter,
  sendNewsletter,
  testNewsletter,
  type ApiSession,
  type NewsletterInput,
  type NewsletterList,
} from "@/lib/api";
import { fill } from "@/lib/i18n";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { mailReason } from "@/lib/mail-failure";
import { readSession } from "@/lib/server-api";

export type DraftState = ActionState & {
  /** Message tel qu'il partira, affiché dans l'aperçu. */
  html?: string;
  /** Renseigné quand il ne reste qu'à confirmer : nombre de destinataires. */
  ready?: number;
  sent?: boolean;
};

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

const draft = (form: FormData): NewsletterInput => ({
  subject: field(form, "subject"),
  body: field(form, "body"),
  audiences: form.getAll("audience").map(String) as NewsletterList[],
  buttonLabel: field(form, "buttonLabel") || undefined,
  buttonUrl: field(form, "buttonUrl") || undefined,
  announce: form.get("announce") === "on",
});

async function run<T extends ActionState>(
  work: (session: ApiSession, text: AdminTranslator) => Promise<T>,
): Promise<T | ActionState> {
  const text = adminText(await currentLocale());
  try {
    return await work(await readSession(), text);
  } catch (cause) {
    return { error: cause instanceof ApiError ? cause.message : text("change/panne"), ok: null };
  }
}

/**
 * Un seul formulaire, quatre gestes : aperçu, essai, préparation, envoi.
 *
 * « Préparer » compte les destinataires sans rien envoyer ; seul « Envoyer à
 * N personnes » lance la campagne.
 */
export async function composeNewsletter(
  _state: DraftState,
  form: FormData,
): Promise<DraftState> {
  const input = draft(form);
  const intent = field(form, "intent");
  return run<DraftState>(async (session, text) => {
    const refuse = (error: string): DraftState => ({ error, ok: null });
    if (input.subject.length < 3) return refuse(text("newsletter/court-objet"));
    if (input.body.length < 10) return refuse(text("newsletter/court-message"));
    if (input.audiences.length === 0) return refuse(text("newsletter/aucune-liste"));

    if (intent === "send") {
      const result = await sendNewsletter({ ...input, send: true }, session);
      revalidatePath("/admin/newsletter");
      return {
        error: null,
        ok: fill(text("newsletter/partie"), { n: result.audience ?? 0 }),
        sent: true,
      };
    }
    const { html } = await previewNewsletter(input, session);
    if (intent === "test") {
      const to = field(form, "to");
      const result = await testNewsletter({ ...input, to }, session);
      return result.sent
        ? { error: null, ok: `${text("newsletter/essai-ok")} ${to}.`, html }
        : { error: mailReason(text, { reason: result.reason, error: null }), ok: null, html };
    }
    if (intent === "prepare") {
      const { audience } = await sendNewsletter({ ...input, send: false }, session);
      return { error: null, ok: text("newsletter/verifier"), html, ready: audience ?? 0 };
    }
    return { error: null, ok: null, html };
  });
}

export async function changeCampaign(_state: ActionState, form: FormData): Promise<ActionState> {
  const id = field(form, "id");
  return run(async (session, text) => {
    const remove = field(form, "intent") === "delete";
    if (remove) await deleteCampaign(id, session);
    else await announceCampaign(id, field(form, "announce") === "1", session);
    revalidatePath("/", "layout");
    return { error: null, ok: remove ? text("newsletter/supprimee") : null };
  });
}
