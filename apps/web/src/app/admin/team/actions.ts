"use server";

import { revalidatePath } from "next/cache";
import { ApiError, createTeamMember, updateTeamMember } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type FormState = { error: string | null; ok: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

function codes(formData: FormData, field: string): string[] {
  return formData
    .getAll(field)
    .map((value) => (typeof value === "string" ? value.trim().toUpperCase() : ""))
    .filter((code) => /^[A-Z]{2}$/.test(code));
}

export async function submitMember(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = text(formData.get("email"));
  const fullName = text(formData.get("fullName"));
  const role = text(formData.get("role")) ?? "AGENT";
  const agencyId = text(formData.get("agencyId"));
  const countries = codes(formData, "countries");
  const permissions = formData
    .getAll("permissions")
    .filter((value): value is string => typeof value === "string");

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { error: "Une adresse email valide est obligatoire.", ok: null };
  }
  if (!fullName || fullName.length < 2) {
    return { error: "Le nom complet est obligatoire.", ok: null };
  }

  const session = await readSession();

  let created: Awaited<ReturnType<typeof createTeamMember>> | null = null;

  try {
    created = await createTeamMember(
      {
        email,
        fullName,
        role,
        phone: text(formData.get("phone")),
        agencyId,
        countries,
        permissions,
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible d'ajouter ce membre.",
      ok: null,
    };
  }

  revalidatePath("/admin/team");
  revalidatePath("/admin");

  if (created?.initialPassword) {
    return {
      error: null,
      ok:
        `${fullName} a rejoint l'équipe. Mot de passe initial à lui transmettre ` +
        `(affiché une seule fois) : ${created.initialPassword} — connexion avec ${email}. ` +
        `Il peut le changer dans Réglages.`,
    };
  }

  return {
    error: null,
    ok: `${fullName} a rejoint l'équipe. Aucun accès de connexion n'a pu être créé automatiquement : utilisez « Renvoyer un mot de passe » depuis sa fiche.`,
  };
}

/** Met à jour rôle, pays, permissions et activation. */
export async function saveMember(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre introuvable.", ok: null };

  const countries = formData.has("countries")
    ? codes(formData, "countries")
    : undefined;
  const permissions = formData.has("permissions")
    ? formData
        .getAll("permissions")
        .filter((value): value is string => typeof value === "string")
    : undefined;

  const session = await readSession();

  try {
    await updateTeamMember(
      id,
      {
        role: text(formData.get("role")),
        agencyId: formData.has("agencyId")
          ? (text(formData.get("agencyId")) ?? null)
          : undefined,
        countries,
        permissions,
        isActive:
          formData.has("isActive")
            ? formData.get("isActive") === "true"
            : undefined,
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError ? cause.message : "Enregistrement impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/team");
  revalidatePath(`/admin/team/${id}`);
  revalidatePath("/admin");
  return { error: null, ok: "Modifications enregistrées." };
}
