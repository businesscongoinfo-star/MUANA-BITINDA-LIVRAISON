"use server";

import { revalidatePath } from "next/cache";
import { readSession } from "@/lib/server-api";
import { sendNewsletter, type NewsletterResult } from "@/lib/api";

export type NewsletterState = {
  error: string | null;
  result: NewsletterResult | null;
  /** `true` quand l'envoi a été simulé : l'agent doit confirmer. */
  needsConfirmation: boolean;
};

export const emptyNewsletterState: NewsletterState = {
  error: null,
  result: null,
  needsConfirmation: false,
};

/**
 * Envoi de la newsletter.
 *
 * Deux temps : le premier passage **simule** (aucun message ne part) et
 * annonce le nombre de destinataires ; le second, déclenché par le bouton
 * « Confirmer l'envoi », envoie réellement. Une campagne ne part donc jamais
 * d'un simple clic dans un formulaire rempli par erreur.
 */
export async function submitNewsletter(
  _previous: NewsletterState,
  formData: FormData,
): Promise<NewsletterState> {
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const confirm = String(formData.get("confirm") ?? "") === "1";
  const recipients = formData
    .getAll("recipient")
    .map((value) => String(value))
    .filter(Boolean);

  if (subject.length < 3) {
    return { error: "Indiquez un objet d'au moins 3 caractères.", result: null, needsConfirmation: false };
  }
  if (body.length < 10) {
    return {
      error: "Le message est trop court (10 caractères minimum).",
      result: null,
      needsConfirmation: false,
    };
  }

  try {
    const session = await readSession();
    const result = await sendNewsletter(
      {
        subject,
        body,
        recipientIds: recipients.length ? recipients : undefined,
        send: confirm,
      },
      session,
    );

    if (!confirm) {
      return { error: null, result, needsConfirmation: true };
    }

    revalidatePath("/admin/newsletter");
    return { error: null, result, needsConfirmation: false };
  } catch (cause) {
    return {
      error:
        cause instanceof Error
          ? cause.message
          : "L'envoi a échoué. Vérifiez la configuration e-mail dans les Réglages.",
      result: null,
      needsConfirmation: false,
    };
  }
}
