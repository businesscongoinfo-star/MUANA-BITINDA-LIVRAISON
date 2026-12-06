"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, createShipment } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type FormState = { error: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

function number(value: FormDataEntryValue | null): number | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Une partie (expéditeur ou destinataire) :
 *  - `mode=existing` → `senderId`/`recipientId` + fiche sélectionnée ;
 *  - `mode=new` → coordonnées saisies, l'API crée la fiche client.
 */
type Party = {
  id?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
};

function readParty(
  formData: FormData,
  kind: "sender" | "recipient",
): Party | null {
  const id = text(formData.get(`${kind}Id`));

  if (id) {
    // Fiche existante : on transmet l'e-mail saisi au guichet s'il y en a un.
    // L'API ne complète que les champs vides de la fiche — jamais d'écrasement
    // d'une adresse déjà enregistrée.
    const email = text(formData.get(`${kind}Email`));
    return email ? { id, email } : { id };
  }

  const party: Party = {
    fullName: text(formData.get(`${kind}FullName`)),
    phone: text(formData.get(`${kind}Phone`)),
    email: text(formData.get(`${kind}Email`)),
    address: text(formData.get(`${kind}Address`)),
    city: text(formData.get(`${kind}City`)),
  };

  if (!party.fullName || !party.phone) return null;
  return party;
}

const isEmail = (value: string | undefined) =>
  Boolean(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value ?? "");

const digits = (value: string | undefined) =>
  (value ?? "").replace(/\D/g, "").slice(-9);

export async function submitShipment(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const sender = readParty(formData, "sender");
  const recipient = readParty(formData, "recipient");

  if (!sender) {
    return {
      error: "Renseignez le nom complet et le téléphone de l'expéditeur.",
    };
  }
  if (!recipient) {
    return {
      error: "Renseignez le nom complet et le téléphone du destinataire.",
    };
  }
  if (recipient.email && !isEmail(recipient.email)) {
    return { error: "L'adresse e-mail du destinataire est invalide." };
  }
  if (
    (sender.id && sender.id === recipient.id) ||
    (!sender.id &&
      !recipient.id &&
      digits(sender.phone) &&
      digits(sender.phone) === digits(recipient.phone))
  ) {
    return {
      error: "L'expéditeur et le destinataire doivent être différents.",
    };
  }

  const ownerEmail = text(formData.get("ownerEmail"));
  if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return { error: "L'adresse e-mail du reçu est invalide." };
  }

  const expectedAt = text(formData.get("expectedAt"));

  const session = await readSession();

  let shipment;
  try {
    shipment = await createShipment(
      {
        // `sender`/`recipient` remplacent les identifiants quand la fiche est
        // créée à la volée ; l'API résout elle-même la fiche et complète ses
        // champs vides (jamais d'écrasement).
        senderId: sender.id,
        recipientId: recipient.id,
        sender: sender.id ? undefined : sender,
        recipient: recipient.id ? undefined : recipient,
        ownerEmail,
        originAgencyId: text(formData.get("originAgencyId")),
        destinationAgencyId: text(formData.get("destinationAgencyId")),
        courierId: text(formData.get("courierId")),
        originCountry: text(formData.get("originCountry"))?.toUpperCase(),
        destinationCountry: text(
          formData.get("destinationCountry"),
        )?.toUpperCase(),
        originCity: text(formData.get("originCity")),
        destinationCity: text(formData.get("destinationCity")),
        priority: text(formData.get("priority")),
        description: text(formData.get("description")),
        quantity: number(formData.get("quantity")) ?? 1,
        weightKg: number(formData.get("weightKg")),
        price: number(formData.get("price")),
        currency: text(formData.get("currency")) ?? "USD",
        paymentStatus: text(formData.get("paymentStatus")),
        paymentMethod: text(formData.get("paymentMethod")),
        expectedAt: expectedAt ? new Date(expectedAt).toISOString() : undefined,
        notes: text(formData.get("notes")),
        notifyClient: formData.get("notifyClient") !== null,
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible de créer l'expédition pour le moment.",
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/shipments");
  redirect(`/admin/shipments/${shipment.id}?created=1`);
}
