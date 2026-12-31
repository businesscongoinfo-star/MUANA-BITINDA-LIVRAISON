"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  deleteTeamMember,
  createTeamMember,
  renewTeamAccess,
  resetMemberTwoFactor,
  updateTeamMember,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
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

  const t = adminText(await currentLocale());
  return { error: null, ok: t("team/acces-aucun").replace("{name}", fullName) };
}

/**
 * Corrige l'identité d'un membre : nom, e-mail, téléphone.
 *
 * Séparé de `saveMember` parce que ces champs ont une conséquence différente :
 * changer l'e-mail change l'identifiant de connexion, ce qui mérite un
 * formulaire à part et un message explicite.
 */
export async function saveMemberIdentity(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre introuvable.", ok: null };

  const fullName = text(formData.get("fullName"));
  const email = text(formData.get("email"))?.toLowerCase();

  if (!fullName || fullName.length < 2) {
    return { error: "Le nom complet est obligatoire.", ok: null };
  }
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { error: "Une adresse e-mail valide est obligatoire.", ok: null };
  }

  const session = await readSession();

  try {
    await updateTeamMember(
      id,
      { fullName, email, phone: text(formData.get("phone")) ?? null },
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
  return { error: null, ok: "Identité mise à jour." };
}

/**
 * Suspend ou réactive un membre.
 *
 * C'est bien une suspension, pas une suppression : les colis qu'il a traités
 * gardent son nom, et le compte peut être rouvert.
 */
export async function setMemberActive(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!id) return { error: "Membre introuvable.", ok: null };

  const session = await readSession();

  try {
    await updateTeamMember(id, { isActive: active }, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : active
            ? "Réactivation impossible."
            : "Suspension impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/team");
  revalidatePath(`/admin/team/${id}`);
  return {
    error: null,
    ok: active
      ? "Compte réactivé : le membre peut se reconnecter."
      : "Compte suspendu : la connexion est refusée dès la prochaine requête.",
  };
}

/** Crée un nouveau mot de passe initial (super administrateur). */
export async function renewMemberAccess(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre introuvable.", ok: null };
  const t = adminText(await currentLocale());
  try {
    const access = await renewTeamAccess(id, await readSession());
    revalidatePath(`/admin/team/${id}`);
    return {
      error: null,
      ok: t("team/acces-ok")
        .replace("{email}", access.email)
        .replace("{password}", access.initialPassword),
    };
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : "Accès non créé. Réessayez.",
      ok: null,
    };
  }
}

/** Téléphone perdu : retire la double authentification (super administrateur). */
export async function resetMemberProtection(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre introuvable.", ok: null };
  const t = adminText(await currentLocale());
  try {
    await resetMemberTwoFactor(id, await readSession());
    revalidatePath(`/admin/team/${id}`);
    return { error: null, ok: t("2fa/membre-ok") };
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : t("2fa/erreur-autre"),
      ok: null,
    };
  }
}

/** Retire un membre de l'équipe (suspension + retrait de ses pays). */
export async function removeMember(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre introuvable.", ok: null };

  const session = await readSession();

  try {
    await deleteTeamMember(id, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError ? cause.message : "Retrait impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/team");
  revalidatePath(`/admin/team/${id}`);
  return {
    error: null,
    ok: "Membre supprimé : sa fiche a disparu de l'équipe.",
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
