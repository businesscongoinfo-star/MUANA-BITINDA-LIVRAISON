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
  const country = text(formData.get("country"));

  if (!code) return { error: "Le code agence est obligatoire.", ok: null };
  if (!name) return { error: "Le nom de l'agence est obligatoire.", ok: null };
  if (!city) return { error: "La ville est obligatoire.", ok: null };
  if (!country || !/^[A-Z]{2}$/.test(country.toUpperCase())) {
    return { error: "Le pays de l'agence est obligatoire.", ok: null };
  }

  // Responsable : les trois champs vont ensemble, ou aucun.
  const adminName = text(formData.get("adminName"));
  const adminEmail = text(formData.get("adminEmail"));
  const wantsAdmin = Boolean(adminName || adminEmail);

  if (wantsAdmin) {
    if (!adminName || adminName.length < 2) {
      return {
        error: "Le nom du responsable est obligatoire (2 caractères minimum).",
        ok: null,
      };
    }
    if (!adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
      return {
        error: "Une adresse e-mail valide est obligatoire pour le responsable.",
        ok: null,
      };
    }
  }

  const session = await readSession();

  try {
    const created = await createAgency(
      {
        code,
        name,
        city,
        country: country.toUpperCase(),
        address: text(formData.get("address")),
        phone: text(formData.get("phone")),
        ...(wantsAdmin
          ? {
              admin: {
                fullName: adminName as string,
                email: adminEmail as string,
                phone: text(formData.get("adminPhone")),
                password: text(formData.get("adminPassword")),
              },
            }
          : {}),
      },
      session,
    );

    revalidatePath("/admin/agencies");
    revalidatePath("/admin/team");

    const admin = created.admin;

    if (!wantsAdmin || !admin) {
      return { error: null, ok: `Agence ${name} créée.` };
    }

    if (admin.error) {
      return {
        error:
          `Agence ${name} créée, mais son responsable n'a pas pu être ajouté : ` +
          `${admin.error} Créez-le depuis Équipe.`,
        ok: null,
      };
    }

    if (admin.initialPassword) {
      return {
        error: null,
        ok:
          `Agence ${name} créée. Responsable ${admin.fullName} (${admin.email}) ajouté. ` +
          `Mot de passe initial à lui transmettre (affiché une seule fois) : ${admin.initialPassword}`,
      };
    }

    if (admin.accountCreated === false) {
      return {
        error: null,
        ok:
          `Agence ${name} créée. Fiche du responsable ${admin.fullName} enregistrée, mais ` +
          `aucun accès de connexion n'a pu être créé automatiquement : utilisez ` +
          `« Renvoyer un mot de passe » depuis sa fiche (Équipe).`,
      };
    }

    return {
      error: null,
      ok: `Agence ${name} créée avec son responsable ${admin.fullName}.`,
    };
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : "Création impossible.",
      ok: null,
    };
  }
}
