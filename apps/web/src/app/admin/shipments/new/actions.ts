"use server";

import { revalidatePath } from "next/cache";
import { isSameParty } from "@mb/shared";
import { redirect } from "next/navigation";
import { ApiError, createShipment } from "@/lib/api";
import { explainOutdatedApi, unknownProperties } from "@/lib/api-compat";
import { readSession } from "@/lib/server-api";

export type FormState = { error: string | null };

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Lignes de frais additionnels du formulaire.
 *
 * Le prix saisi reste la **base** : le serveur additionne lui-même
 * (`base + somme`) pour stocker le total — jamais de double saisie.
 */
function parseExtras(
  formData: FormData,
): { label: string; amount: number }[] | undefined {
  const ids = formData
    .getAll("extras-order")
    .filter((value): value is string => typeof value === "string" && value !== "");
  const lines = ids
    .map((id) => ({
      label: text(formData.get(`extras-${id}-label`)) ?? "",
      amount: number(formData.get(`extras-${id}-amount`)) ?? 0,
    }))
    .filter((line) => line.label !== "" && line.amount > 0);
  return lines.length > 0 ? lines : undefined;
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

/**
 * Expéditeur ou destinataire, toujours **saisi** (jamais choisi dans le carnet
 * clients).
 *
 * L'expéditeur est un agent de l'agence : le formulaire transmet ses
 * coordonnées (`senderFullName`, `senderPhone`, `senderEmail`), et l'API crée
 * ou retrouve la fiche correspondante. Le destinataire est saisi à la main de
 * la même façon. Aucun `senderId`/`recipientId` n'est envoyé : accepter un
 * identifiant client comme expéditeur était justement le défaut à corriger.
 */
function readParty(
  formData: FormData,
  kind: "sender" | "recipient",
): Party | null {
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
  if (sender.id && recipient.id && sender.id === recipient.id) {
    return {
      error:
        "L'expéditeur et le destinataire désignent la même fiche client : choisissez deux fiches différentes.",
    };
  }
  // Même nom et même numéro : c'est la même personne. Un numéro partagé avec
  // un nom différent reste accepté (ligne familiale ou de bureau).
  if (
    (!sender.id || !recipient.id) &&
    isSameParty(sender, recipient)
  ) {
    return {
      error:
        "L'expéditeur et le destinataire seraient la même personne (même nom et même numéro). Si le numéro est partagé, indiquez le nom de l'autre personne.",
    };
  }

  // Règle de la vague 4 : sans bureau de destination, le dossier n'apparaît
  // chez personne à l'arrivée. On refuse la saisie tout de suite, avec la
  // raison, plutôt que de laisser l'API renvoyer une erreur technique.
  const destinationAgencyId = text(formData.get("destinationAgencyId"));
  if (!destinationAgencyId) {
    return {
      error:
        "Choisissez le bureau de destination : c'est lui qui recevra le colis et le remettra au client.",
    };
  }

  // Un colis ne peut pas partir d'un dépôt et arriver au même endroit : le
  // dossier ne serait traité par personne en route. La fiche de départ prévaut
  // sur le pays saisi à part, ils doivent donc concorder.
  const originAgencyId = text(formData.get("originAgencyId"));
  if (originAgencyId && originAgencyId === destinationAgencyId) {
    return {
      error:
        "Le bureau de départ et le bureau d'arrivée sont le même : choisissez deux dépôts différents.",
    };
  }

  const ownerEmail = text(formData.get("ownerEmail"));
  if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return { error: "L'adresse e-mail du reçu est invalide." };
  }

  const expectedAt = text(formData.get("expectedAt"));

  const session = await readSession();

  /**
   * Corps de la requête, du plus récent au plus ancien.
   *
   * Les champs facultatifs récents (`ownerEmail`, parties libres) sont retirés
   * un à un si l'API les refuse : mieux vaut enregistrer le colis sans e-mail
   * que de bloquer l'agent au guichet. `senderId`/`recipientId` restent
   * toujours présents, une API ancienne les exige.
   */
  const draft: Record<string, unknown> = {
        // `sender`/`recipient` remplacent les identifiants quand la fiche est
        // créée à la volée ; l'API résout elle-même la fiche et complète ses
        // champs vides (jamais d'écrasement).
        senderId: sender.id,
        recipientId: recipient.id,
        sender: sender.id ? undefined : sender,
        recipient: recipient.id ? undefined : recipient,
        ownerEmail,
        originAgencyId,
        destinationAgencyId,
        // Itinéraire multi-étapes (Chine → Dubaï → Congo) : la liste arrive
        // sous forme de valeurs multiples, dans l'ordre choisi.
        itinerary: formData
          .getAll("itinerary")
          .map((value) => (typeof value === "string" ? value.trim() : ""))
          .filter((value) => value !== "" && value !== destinationAgencyId),
        transportMode: text(formData.get("transportMode")),
        serviceLevel: text(formData.get("serviceLevel")),
        supplier: text(formData.get("supplier")),
        clientRef: text(formData.get("clientRef")),
        volumeM3: number(formData.get("volumeM3")),
        // Photo déjà envoyée au stockage par le champ de saisie (appareil ou
        // galerie) : on ne transmet que son URL signée.
        photoUrl: text(formData.get("photoUrl")) || undefined,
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
        // Nature de la marchandise : elle justifie le supplément de prix
        // appliqué par la grille, et reste lisible sur le dossier.
        cargoCategory: text(formData.get("cargoCategory")),
        // Prix de base : si des frais sont présents, le serveur calcule le
        // total (base + somme) avant d'enregistrer.
        price: number(formData.get("price")),
        extras: parseExtras(formData),
        currency: text(formData.get("currency")) ?? "USD",
        paymentStatus: text(formData.get("paymentStatus")),
        paymentMethod: text(formData.get("paymentMethod")),
        expectedAt: expectedAt ? new Date(expectedAt).toISOString() : undefined,
        notes: text(formData.get("notes")),
        notifyClient: formData.get("notifyClient") !== null,
  };

  /** Champs déclarés par l'API en cours comme inconnus. */
  const dropped: string[] = [];

  let shipment;
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        shipment = await createShipment(draft, session);
        break;
      } catch (cause) {
        if (!(cause instanceof ApiError)) throw cause;

        const unknown = unknownProperties(cause.message).filter(
          (name) => name in draft,
        );
        // Deux essais suffisent : ownerEmail puis les parties libres.
        if (unknown.length === 0 || attempt >= 2) throw cause;

        for (const name of unknown) {
          delete draft[name];
          dropped.push(name);
        }
      }
    }
  } catch (cause) {
    const message = cause instanceof ApiError ? cause.message : null;
    return {
      error:
        (message ? explainOutdatedApi(message) : null) ??
        message ??
        "Impossible de créer l'expédition pour le moment.",
    };
  }

  revalidatePath("/admin");
  revalidatePath("/admin/shipments");

  // L'API a ignoré un champ récent (ownerEmail / parties) : l'agent doit
  // savoir que le message automatique n'est pas parti, sans perdre le colis.
  const notice =
    dropped.includes("ownerEmail") || dropped.includes("sender")
      ? "outdated-api"
      : null;

  redirect(
    `/admin/shipments/${shipment.id}?created=1${notice ? `&notice=${notice}` : ""}`,
  );
}
