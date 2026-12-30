/**
 * Ce qu'un visiteur anonyme peut lire d'un colis.
 *
 * Les quatre derniers chiffres du téléphone servent de **second facteur**
 * (`GET /public/client`) : le numéro de suivi circule sur les étiquettes. Les
 * renvoyer avec le suivi public donnait la réponse avec la question.
 */
type Contact = { city: string | null; phoneEnding?: string | null } | null;

type Tracked = {
  trackingNumber: string;
  sender?: Contact;
  recipient?: Contact;
  contactEnding?: string | null;
};

const cityOnly = (contact: Contact | undefined) =>
  contact ? { city: contact.city } : null;

/** Retire les fins de téléphone d'un suivi. */
export function withoutPhoneEndings<T extends Tracked>(shipment: T) {
  const { sender, recipient, contactEnding: _ending, ...rest } = shipment;
  return { ...rest, sender: cityOnly(sender), recipient: cityOnly(recipient) };
}

/** `MB-2026-000123` → `MB-2026-••••23` : reconnaissable, mais inutilisable. */
export const maskTracking = (value: string) =>
  value.replace(/[^-]{3,}$/, (tail) => '•'.repeat(tail.length - 2) + tail.slice(-2));

/** Aperçu de la page d'accueil : un trajet et une étape, aucun client. */
export function anonymousPreview<T extends Tracked & {
  description?: string | null;
  events?: { status: string; createdAt: unknown }[];
}>(shipment: T) {
  return {
    ...withoutPhoneEndings(shipment),
    trackingNumber: maskTracking(shipment.trackingNumber),
    description: null,
    sender: null,
    recipient: null,
    events: (shipment.events ?? []).map(({ status, createdAt }) => ({
      status,
      location: null,
      note: null,
      createdAt,
    })),
  };
}
