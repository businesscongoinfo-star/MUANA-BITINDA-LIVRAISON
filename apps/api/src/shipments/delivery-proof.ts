import { ShipmentStatus } from '../common/enums.js';

/**
 * Preuve de livraison : qui a reçu le colis, quand, et sa signature.
 *
 * Rangée dans sa propre collection, pas sur le colis : la fiche d'un colis est
 * relue par des écrans publics, une signature n'a rien à y faire. Elle est
 * gardée en **tracé** (coordonnées), jamais en image publique.
 */

/** Lien de la personne qui reçoit avec le destinataire. */
export const RECEIVER_RELATIONS = ['RECIPIENT', 'FAMILY', 'COLLEAGUE', 'OTHER'] as const;
/** Pourquoi il n'y a pas de signature ; une photo de la remise la remplace. */
export const NO_SIGNATURE_REASONS = ['UNABLE', 'REFUSED', 'DEVICE'] as const;

export type DeliveryProof = {
  id: string;
  trackingNumber: string;
  receivedBy: string;
  relation: (typeof RECEIVER_RELATIONS)[number];
  pieceId: string | null;
  signature: string | null;
  noSignatureReason: (typeof NO_SIGNATURE_REASONS)[number] | null;
  photoUrl: string | null;
  note: string | null;
  deliveredAt: Date;
  handedById: string | null;
  handedByName: string | null;
  agencyId: string | null;
};

/** `M12 30L14 32…` : traits d'un cadre de 999 points, rien d'autre. */
export const SIGNATURE_PATTERN = /^(?:M\d{1,3} \d{1,3}(?:L\d{1,3} \d{1,3})+)+$/;
export const SIGNATURE_MAX = 16_000;
/** En dessous, c'est un doigt posé par erreur, pas une signature. */
const SIGNATURE_MIN_INK = 60;

/** Longueur tracée, tous traits confondus. */
export function inkLength(signature: string): number {
  let total = 0;
  for (const stroke of signature.split('M').filter(Boolean)) {
    const points = stroke.split('L').map((point) => point.split(' ').map(Number));
    for (let i = 1; i < points.length; i += 1) {
      total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    }
  }
  return total;
}

export const isRealSignature = (signature: string): boolean =>
  SIGNATURE_PATTERN.test(signature) && inkLength(signature) >= SIGNATURE_MIN_INK;

type Deliverable = {
  status: string;
  availableForPickup?: boolean;
  receivedAt?: unknown;
};

/** Pourquoi ce colis ne peut pas être remis maintenant, sinon `null`. */
export function deliveryObstacle(shipment: Deliverable): string | null {
  switch (shipment.status) {
    case ShipmentStatus.DELIVERED:
      return 'Ce colis a déjà été remis.';
    case ShipmentStatus.CANCELLED:
      return 'Ce colis est annulé : il ne peut pas être remis.';
    case ShipmentStatus.RETURNED:
      return 'Ce colis a été retourné : il ne peut pas être remis.';
    case ShipmentStatus.PENDING:
    case ShipmentStatus.CONFIRMED:
      // Un bureau peut réceptionner un colis sans que son statut ait avancé.
      return shipment.availableForPickup || shipment.receivedAt
        ? null
        : 'Ce colis n’a pas encore été pris en charge : faites d’abord avancer son statut.';
    default:
      return null;
  }
}

/** Ce que le client connecté lit : ni pièce d'identité, ni note interne. */
export function proofForClient(proof: DeliveryProof) {
  const { receivedBy, relation, signature, noSignatureReason, photoUrl, deliveredAt } = proof;
  return { receivedBy, relation, signature, noSignatureReason, photoUrl, deliveredAt };
}
