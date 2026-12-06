/** Libellés français des statuts, pour les messages client. */
export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  UNPAID: 'Non payé',
  PARTIALLY_PAID: 'Partiellement payé',
  PAID: 'Payé',
  REFUNDED: 'Remboursé',
};

export const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: 'enregistrée',
  CONFIRMED: 'confirmée',
  PICKED_UP: 'récupérée',
  IN_TRANSIT: 'en transit',
  OUT_FOR_DELIVERY: 'en cours de livraison',
  DELIVERED: 'livrée',
  RETURNED: 'retournée',
  CANCELLED: 'annulée',
};

export const PRIORITY_LABELS: Record<string, string> = {
  STANDARD: 'Standard',
  EXPRESS: 'Express',
  SAME_DAY: 'Jour même',
};
