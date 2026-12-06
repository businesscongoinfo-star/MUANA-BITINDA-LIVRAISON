"use server";

import { revalidatePath } from "next/cache";
import { ApiError, createCustomer } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type FormState = { error: string | null; ok: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

export async function submitCustomer(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const fullName = text(formData.get("fullName"));
  const phone = text(formData.get("phone"));

  if (!fullName || fullName.length < 2) {
    return { error: "Le nom complet est obligatoire.", ok: null };
  }
  if (!phone || phone.replace(/\D/g, "").length < 6) {
    return { error: "Un numéro de téléphone valide est obligatoire.", ok: null };
  }

  const session = await readSession();

  try {
    await createCustomer(
      {
        type: text(formData.get("type")) ?? "INDIVIDUAL",
        fullName,
        phone,
        email: text(formData.get("email")),
        city: text(formData.get("city")),
        address: text(formData.get("address")),
        taxId: text(formData.get("taxId")),
        notes: text(formData.get("notes")),
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible d'enregistrer le client.",
      ok: null,
    };
  }

  revalidatePath("/admin/customers");
  return { error: null, ok: `${fullName} a été enregistré.` };
}
