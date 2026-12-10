"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ApiError,
  deleteAgency,
  listTeam,
  nominateAgencyManager,
  updateAgency,
  updateTeamMember,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";

/**
 * Gestion d'une agence existante : renommer, déplacer, suspendre, rouvrir.
 *
 * Un seul formulaire, une seule action : c'est volontaire. Chaque champ envoyé
 * est appliqué tel quel, les champs vides sont ignorés — renommer une agence ne
 * doit pas effacer son téléphone par oubli.
 */

export type ManageState = { error: string | null; ok: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

export async function saveAgency(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Agence introuvable.", ok: null };

  const name = text(formData.get("name"));
  if (name !== undefined && name.length < 2) {
    return { error: "Le nom doit compter au moins 2 caractères.", ok: null };
  }

  const country = text(formData.get("country"))?.toUpperCase();
  if (country !== undefined && !/^[A-Z]{2}$/.test(country)) {
    return { error: "Le pays doit être un code à 2 lettres.", ok: null };
  }

  const session = await readSession();

  try {
    await updateAgency(
      id,
      {
        name,
        city: text(formData.get("city")),
        country,
        address: text(formData.get("address")) ?? null,
        phone: text(formData.get("phone")) ?? null,
        isActive:
          formData.get("isActive") === null
            ? undefined
            : formData.get("isActive") === "true",
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError ? cause.message : "Modification impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/agencies");
  revalidatePath("/admin/network");
  return { error: null, ok: "Agence mise à jour." };
}

/** Rouvre une agence fermée par erreur : elle réintègre le réseau actif. */
export async function reopenAgency(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Agence introuvable.", ok: null };

  const session = await readSession();

  try {
    await updateAgency(id, { isActive: true }, session);
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : "Réouverture impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/agencies");
  revalidatePath("/admin/network");
  return { error: null, ok: "Agence rouverte : elle accepte de nouveau des colis." };
}

/**
 * Supprime une agence.
 *
 * La fiche quitte réellement le réseau. L'API grave d'abord son nom sur chaque
 * colis qui la cite (suivi et reçus restent lisibles) puis écrit une trace dans
 * l'historique ; la réponse le rappelle pour que l'administrateur sache ce qui
 * subsiste après le clic.
 */
export async function deleteAgencyAction(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Agence introuvable.", ok: null };
  const name = text(formData.get("name")) ?? "Agence";

  const session = await readSession();

  try {
    await deleteAgency(id, session);
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : "Suppression impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/agencies");
  revalidatePath("/admin/network");

  /*
   * Le message ne peut pas vivre dans la carte : la carte vient d'être
   * supprimée, et le retour d'action s'afficherait dans un bloc qui n'existe
   * plus — l'administrateur ne verrait rien. On redirige donc vers la liste
   * avec le nom en paramètre, affiché en bannière.
   */
  redirect(`/admin/agencies?supprimee=${encodeURIComponent(name)}`);
}

/** Ferme une agence : elle n'accueille plus de colis, son historique reste. */
export async function closeAgency(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Agence introuvable.", ok: null };

  const session = await readSession();

  try {
    // Fermer, c'est désactiver — pas supprimer : l'agence garde ses colis.
    await updateAgency(id, { isActive: false }, session);
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : "Fermeture impossible.",
      ok: null,
    };
  }

  revalidatePath("/admin/agencies");
  revalidatePath("/admin/network");
  return {
    error: null,
    ok: "Agence fermée. Les colis déjà enregistrés restent consultables.",
  };
}

/**
 * Nomme le responsable d'une agence, ou retire cette fonction.
 *
 * Trois gestes, un seul formulaire : rattacher un agent existant, créer une
 * nouvelle personne, ou retirer la fonction. Le mot de passe initial n'est
 * renvoyé qu'une fois — le message le dit explicitement, sinon il est perdu.
 */
export async function nominateAgencyManagerAction(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Agence introuvable.", ok: null };

  const session = await readSession();

  try {
    const result = await nominateAgencyManager(
      id,
      {
        userId: text(formData.get("userId")),
        fullName: text(formData.get("fullName")),
        email: text(formData.get("email")),
        phone: text(formData.get("phone")),
        password: text(formData.get("password")),
        revoke: formData.get("revoke") === "1",
      },
      session,
    );

    revalidatePath("/admin/agencies");
    revalidatePath("/admin/team");

    const password = result.manager?.initialPassword;
    return {
      error: null,
      ok: password
        ? `${result.message} Mot de passe initial : ${password} — notez-le maintenant, il ne sera plus affiché.`
        : result.message,
    };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Nomination impossible : vérifiez la connexion.",
      ok: null,
    };
  }
}

/**
 * Rattache un agent existant à ce dépôt, ou l'en retire.
 *
 * `userId` seul : on **affecte** ; avec `detach=1` : on **retire** du dépôt
 * sans toucher à la fiche (elle reste dans l'équipe, sans affectation).
 *
 * Le rôle et les permissions ne sont pas modifiés : nommer un responsable
 * relève de la nomination dédiée. Déplacer un agent vers un dépôt qui a déjà
 * son responsable ne doit pas le promouvoir ni lui retirer ses accès.
 */
export async function assignAgencyStaffAction(
  _previous: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const agencyId = text(formData.get("agencyId"));
  const userId = text(formData.get("userId"));
  if (!agencyId || !userId) {
    return { error: "Choisissez un membre de l'équipe.", ok: null };
  }

  const session = await readSession();
  const detach = formData.get("detach") === "1";

  try {
    // Le nom sert le message : on le lit sur la fiche, pas dans le formulaire.
    const member = await listTeam({}, session)
      .then((page) => page.data.find((item) => item.id === userId))
      .catch(() => null);

    await updateTeamMember(userId, { agencyId: detach ? null : agencyId }, session);

    revalidatePath("/admin/agencies");
    revalidatePath("/admin/team");
    revalidatePath("/admin");

    const name = member?.fullName ?? "L'agent";
    return {
      error: null,
      ok: detach
        ? `${name} n'est plus rattaché à ce dépôt (sa fiche reste dans l'équipe).`
        : `${name} travaille désormais dans ce dépôt.`,
    };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Affectation impossible : vérifiez la connexion.",
      ok: null,
    };
  }
}
