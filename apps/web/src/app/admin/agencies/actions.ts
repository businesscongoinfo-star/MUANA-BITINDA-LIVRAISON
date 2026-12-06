"use server";

import { revalidatePath } from "next/cache";
import { ApiError, createAgency } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type FormState = { error: string | null; ok: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

export async function submitAgency(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const code = text(formData.get("code"));
  const name = text(formData.get("name"));
  const city = text(formData.get("city"));

  if (!code) return { error: "Le code agence est obligatoire.", ok: null };
  if (!name) return { error: "Le nom de l'agence est obligatoire.", ok: null };
  if (!city) return { error: "La ville est obligatoire.", ok: null };

  const session = await readSession();

  try {
    await createAgency(
      {
        code,
        name,
        city,
        address: text(formData.get("address")),
        phone: text(formData.get("phone")),
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError ? cause.message : "Création impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/agencies");
  return { error: null, ok: `Agence ${name} créée.` };
}
