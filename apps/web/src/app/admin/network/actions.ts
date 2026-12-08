"use server";

import { revalidatePath } from "next/cache";
import { ApiError, createNetworkItem } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type NetworkFormState = { error: string | null; ok: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

/** Crée un pays, une ville, un site ou une zone, puis rafraîchit l'écran. */
async function submit(
  kind: "countries" | "cities" | "sites" | "zones",
  payload: Record<string, unknown>,
  success: string,
): Promise<NetworkFormState> {
  const session = await readSession();

  try {
    await createNetworkItem(kind, payload, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : `Création impossible (${kind}).`,
      ok: null,
    };
  }

  revalidatePath("/admin/network");
  revalidatePath("/admin/agencies");
  return { error: null, ok: success };
}

export async function addCountry(
  _previous: NetworkFormState,
  formData: FormData,
): Promise<NetworkFormState> {
  const code = text(formData.get("code"));
  const name = text(formData.get("name"));

  if (!code || !/^[A-Za-z]{2}$/.test(code)) {
    return {
      error: "Le code pays doit compter exactement 2 lettres (ex. TG, SN).",
      ok: null,
    };
  }
  if (!name) return { error: "Le nom du pays est obligatoire.", ok: null };

  return submit(
    "countries",
    {
      code: code.toUpperCase(),
      name,
      dialCode: text(formData.get("dialCode")),
      currency: text(formData.get("currency")),
    },
    `Pays ${name} ouvert dans le réseau.`,
  );
}

export async function addCity(
  _previous: NetworkFormState,
  formData: FormData,
): Promise<NetworkFormState> {
  const country = text(formData.get("country"));
  const name = text(formData.get("name"));

  if (!country) return { error: "Choisissez le pays de la ville.", ok: null };
  if (!name) return { error: "Le nom de la ville est obligatoire.", ok: null };

  return submit(
    "cities",
    { country: country.toUpperCase(), name, region: text(formData.get("region")) },
    `Ville ${name} ajoutée.`,
  );
}

export async function addSite(
  _previous: NetworkFormState,
  formData: FormData,
): Promise<NetworkFormState> {
  const code = text(formData.get("code"));
  const name = text(formData.get("name"));
  const country = text(formData.get("country"));
  const city = text(formData.get("city"));
  const type = text(formData.get("type"));

  if (!code) return { error: "Le code du site est obligatoire.", ok: null };
  if (!name) return { error: "Le nom du site est obligatoire.", ok: null };
  if (!country) return { error: "Le pays du site est obligatoire.", ok: null };
  if (!city) return { error: "La ville du site est obligatoire.", ok: null };
  if (!type) return { error: "Choisissez le type de site.", ok: null };

  return submit(
    "sites",
    {
      code,
      name,
      type,
      country: country.toUpperCase(),
      city,
      address: text(formData.get("address")),
      phone: text(formData.get("phone")),
      email: text(formData.get("email")),
    },
    `Site ${name} créé.`,
  );
}

export async function addZone(
  _previous: NetworkFormState,
  formData: FormData,
): Promise<NetworkFormState> {
  const name = text(formData.get("name"));
  const country = text(formData.get("country"));

  if (!name) return { error: "Le nom de la zone est obligatoire.", ok: null };
  if (!country) return { error: "Le pays de la zone est obligatoire.", ok: null };

  const surcharge = text(formData.get("surcharge"));

  return submit(
    "zones",
    {
      name,
      country: country.toUpperCase(),
      city: text(formData.get("city")),
      agencyId: text(formData.get("agencyId")),
      ...(surcharge ? { surcharge: Number(surcharge) } : {}),
    },
    `Zone ${name} créée.`,
  );
}
