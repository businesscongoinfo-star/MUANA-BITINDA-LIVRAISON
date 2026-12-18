"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  createFinanceEntryApi,
  deleteFinanceEntryApi,
  getProfile,
  recordPaymentApi,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";
import { FINANCE_ROLES } from "./access";

/**
 * Actions de saisie manuelle de la page Finance (écritures de caisse +
 * encaissement d'un colis).
 *
 * Le garde-fou serveur est double : ici, le rôle doit figurer dans
 * `FINANCE_ROLES` (message localisé) ; côté API, `ManagerGuard('finance.manage')`
 * refuserait toute requête forgée à la main.
 */

function field(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

async function financeContext(): Promise<
  | { ok: true; session: Awaited<ReturnType<typeof readSession>>; tr: ReturnType<typeof adminText> }
  | { ok: false; error: string }
> {
  const session = await readSession();
  const tr = adminText(await currentLocale());
  let role: string | null = null;
  try {
    const profile = await getProfile(session);
    role = profile?.role ?? null;
  } catch {
    role = null;
  }
  if (!role || !FINANCE_ROLES.has(role)) {
    return { ok: false, error: tr("finance/msg-acces") };
  }
  return { ok: true, session, tr };
}

function message(cause: unknown, tr: ReturnType<typeof adminText>): string {
  return cause instanceof ApiError ? cause.message : tr("finance/msg-erreur");
}

/** Nouvelle écriture de caisse (recette ou dépense). */
export async function createEntry(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const context = await financeContext();
  if (!context.ok) return { error: context.error, ok: null };
  const { session, tr } = context;

  const type = field(formData.get("type"));
  if (type !== "RECETTE" && type !== "DEPENSE") {
    return { error: tr("finance/msg-type"), ok: null };
  }
  const amount = Number(field(formData.get("amount")));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: tr("finance/msg-montant"), ok: null };
  }
  const currency = field(formData.get("currency")).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { error: tr("finance/msg-devise"), ok: null };
  }
  const date = field(formData.get("date"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { error: tr("finance/msg-date"), ok: null };
  }
  const note = field(formData.get("note")).slice(0, 300);
  const agencyId = field(formData.get("agencyId"));

  try {
    await createFinanceEntryApi(
      { type, amount, currency, date, note, agencyId },
      session,
    );
  } catch (cause) {
    return { error: message(cause, tr), ok: null };
  }

  revalidatePath("/admin/finance");
  return { error: null, ok: tr("finance/ecriture-creee") };
}

/** Supprime une écriture de caisse affichée dans la liste. */
export async function deleteEntry(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const context = await financeContext();
  if (!context.ok) return { error: context.error, ok: null };
  const { session, tr } = context;

  const id = field(formData.get("id"));
  if (!id) return { error: tr("finance/msg-erreur"), ok: null };

  try {
    await deleteFinanceEntryApi(id, session);
  } catch (cause) {
    return { error: message(cause, tr), ok: null };
  }

  revalidatePath("/admin/finance");
  return { error: null, ok: tr("finance/ecriture-supprimee") };
}

/** Encaissement manuel d'un colis (numéro de suivi + montant reçu). */
export async function recordPayment(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const context = await financeContext();
  if (!context.ok) return { error: context.error, ok: null };
  const { session, tr } = context;

  const trackingNumber = field(formData.get("trackingNumber"));
  if (trackingNumber.length < 3) {
    return { error: tr("finance/msg-suivi"), ok: null };
  }
  const rawAmount = field(formData.get("amount"));
  let amount: number | undefined;
  if (rawAmount) {
    amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: tr("finance/msg-montant"), ok: null };
    }
  }

  try {
    const result = await recordPaymentApi(
      amount === undefined ? { trackingNumber } : { trackingNumber, amount },
      session,
    );
    revalidatePath("/admin/finance");
    const label =
      result.paymentStatus === "PAID"
        ? tr("finance/msg-paye")
        : tr("finance/msg-partiel");
    return { error: null, ok: `${label} ${result.trackingNumber}` };
  } catch (cause) {
    return { error: message(cause, tr), ok: null };
  }
}
