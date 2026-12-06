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

export async function submitShipment(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const senderId = text(formData.get("senderId"));
  const recipientId = text(formData.get("recipientId"));

  if (!senderId || !recipientId) {
    return { error: "Sélectionnez un expéditeur et un destinataire." };
  }
  if (senderId === recipientId) {
    return { error: "L'expéditeur et le destinataire doivent être différents." };
  }

  const expectedAt = text(formData.get("expectedAt"));

  const session = await readSession();

  let shipment;
  try {
    shipment = await createShipment(
      {
        senderId,
        recipientId,
        originAgencyId: text(formData.get("originAgencyId")),
        destinationAgencyId: text(formData.get("destinationAgencyId")),
        courierId: text(formData.get("courierId")),
        originCountry: text(formData.get("originCountry"))?.toUpperCase(),
        destinationCountry: text(formData.get("destinationCountry"))?.toUpperCase(),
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
