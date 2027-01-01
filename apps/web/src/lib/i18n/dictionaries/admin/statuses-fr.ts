/**
 * Libellés des statuts métier — français.
 *
 * Ces mots vivent aujourd'hui dans `lib/api.ts` (en français) et s'affichent
 * partout : listes d'expéditions, badges, historique, centre WhatsApp. Les
 * traduire ici évite d'inventer une seconde source ; les écrans lisent le
 * dictionnaire, `lib/api.ts` reste la vérité des statuts eux-mêmes.
 */
export const statusesFr = {
  shipment: {
    PENDING: "Enregistrée",
    CONFIRMED: "Confirmée",
    PICKED_UP: "Récupérée",
    IN_TRANSIT: "En transit",
    OUT_FOR_DELIVERY: "En livraison",
    DELIVERED: "Livrée",
    RETURNED: "Retournée",
    CANCELLED: "Annulée",
  },
  priority: {
    STANDARD: "Standard",
    EXPRESS: "Express",
    SAME_DAY: "Jour même",
  },
  payment: {
    UNPAID: "Non payé",
    PARTIALLY_PAID: "Partiellement payé",
    PAID: "Payé",
    REFUNDED: "Remboursé",
  },
  quote: {
    NEW: "Nouvelle demande",
    IN_PROGRESS: "En cours de traitement",
    QUOTED: "Devis envoyé",
    WON: "Affaire gagnée",
    LOST: "Affaire perdue",
    CANCELLED: "Annulée",
  },
  deliveryRequest: {
    PENDING: "Déposée",
    REVIEWING: "À l'étude",
    QUOTED: "Devis envoyé",
    ACCEPTED: "Acceptée",
    REJECTED: "Refusée",
    COMPLETED: "Traitée",
  },
  support: {
    OPEN: "Ouverte",
    PENDING: "En attente du client",
    RESOLVED: "Résolue",
  },
  severity: {
    LOW: "Faible",
    NORMAL: "Normale",
    HIGH: "Élevée",
  },
  whatsapp: {
    PENDING: "En attente",
    SENDING: "En cours d’envoi",
    ACCEPTED: "Envoyé au fournisseur",
    DELIVERED: "Distribué",
    READ: "Lu",
    FAILED: "Échec",
    RETRY: "Nouvelle tentative programmée",
    SKIPPED: "Non envoyé",
  },
  audit: {
    "shipment.update": "Correction d’expédition",
    "shipment.status": "Changement de statut",
    "shipment.deliver": "Colis remis",
    "customer.update": "Modification de fiche client",
    "user.create": "Création de membre",
    "user.update": "Modification de membre",
    "user.2fa.enable": "Double authentification activée",
    "user.2fa.disable": "Double authentification désactivée",
    "user.2fa.reset": "Double authentification réinitialisée",
    "customer.delete": "Compte client supprimé par son titulaire",
    "site.update": "Mise à jour des informations du site",
    "agency.delete": "Suppression d’une agence",
  },
};

/** Forme du bloc précédent, déduite du français. */
export type StatusDictionary = typeof statusesFr;
