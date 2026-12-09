import type {
  Customer,
  DeliveryRequest,
  Incident,
  QuoteRecord,
  Shipment,
} from "@/lib/api";

/**
 * Dossier client — tout ce qui concerne une personne, sur un seul écran.
 *
 * Pourquoi ce fichier existe : la fiche client de l'administration montrait le
 * nom, deux compteurs et deux listes d'expéditions. Pour répondre à « où en est
 * le dossier de M. X ? », il fallait ouvrir quatre écrans différents et
 * reconstituer la chronologie de tête. Un dossier doit se lire d'un seul
 * tenant : ce qui a bougé, quand, et ce qui reste à faire.
 *
 * Aucune donnée n'est inventée : chaque ligne vient d'un enregistrement de
 * l'API. Une section vide est dite vide, elle n'est pas meublée.
 *
 * Ce module ne fait **aucun appel réseau** : la page décide de ce qu'elle
 * charge et gère ses pannes, cette fonction relie et ordonne.
 */

export type DossierKind = "expedition" | "devis" | "demande" | "incident" | "compte";

export type DossierEntry = {
  id: string;
  kind: DossierKind;
  at: string;
  title: string;
  detail: string;
  href: string | null;
  badge: string | null;
  tone: "neutral" | "good" | "warn";
};

export type DossierStats = {
  shipments: number;
  sent: number;
  received: number;
  inTransit: number;
  delivered: number;
  incidents: number;
  openIncidents: number;
  quotes: number;
  requests: number;
  pendingRequests: number;
  billed: number;
  currency: string;
};

export type DossierTone = {
  /** Libellé de statut d'expédition. */
  status: Record<string, string>;
  /** Libellé de statut de devis. */
  quote: Record<string, string>;
  /** Libellé de statut de demande de livraison. */
  request: Record<string, string>;
  /** Libellé de statut d'incident. */
  incident: Record<string, string>;
  sentBy: string;
  receivedBy: string;
  quoteTitle: string;
  requestTitle: string;
  incidentTitle: string;
  accountTitle: string;
};

/**
 * Libellés. Le dossier est un écran de travail interne : ils sont donnés par
 * l'appelant plutôt que codés ici, pour que la langue choisie s'applique aussi
 * à l'administration le jour où elle y est branchée.
 */
export const DOSSIER_TONES: Record<"fr" | "en" | "pt", DossierTone> = {
  fr: {
    status: {
      PENDING: "Enregistrée",
      CONFIRMED: "Confirmée",
      PICKED_UP: "Pris en charge",
      IN_TRANSIT: "En transit",
      OUT_FOR_DELIVERY: "En livraison",
      DELIVERED: "Livré",
      RETURNED: "Retourné",
      CANCELLED: "Annulé",
    },
    quote: {
      NEW: "Nouvelle",
      IN_PROGRESS: "À l'étude",
      QUOTED: "Devis envoyé",
      WON: "Gagnée",
      LOST: "Perdue",
      CANCELLED: "Annulée",
    },
    request: {
      PENDING: "Déposée",
      REVIEWING: "À l'étude",
      QUOTED: "Devis envoyé",
      ACCEPTED: "Acceptée",
      REJECTED: "Refusée",
      COMPLETED: "Traitée",
    },
    incident: {
      OPEN: "Ouvert",
      IN_PROGRESS: "En cours",
      RESOLVED: "Résolu",
      REJECTED: "Rejeté",
    },
    sentBy: "Envoyée par le client",
    receivedBy: "Reçue par le client",
    quoteTitle: "Demande de devis",
    requestTitle: "Demande de livraison",
    incidentTitle: "Incident",
    accountTitle: "Création de la fiche client",
  },
  en: {
    status: {
      PENDING: "Registered",
      CONFIRMED: "Confirmed",
      PICKED_UP: "Picked up",
      IN_TRANSIT: "In transit",
      OUT_FOR_DELIVERY: "Out for delivery",
      DELIVERED: "Delivered",
      RETURNED: "Returned",
      CANCELLED: "Cancelled",
    },
    quote: {
      NEW: "New",
      IN_PROGRESS: "Under review",
      QUOTED: "Quote sent",
      WON: "Won",
      LOST: "Lost",
      CANCELLED: "Cancelled",
    },
    request: {
      PENDING: "Submitted",
      REVIEWING: "Under review",
      QUOTED: "Quote sent",
      ACCEPTED: "Accepted",
      REJECTED: "Rejected",
      COMPLETED: "Completed",
    },
    incident: {
      OPEN: "Open",
      IN_PROGRESS: "In progress",
      RESOLVED: "Resolved",
      REJECTED: "Rejected",
    },
    sentBy: "Sent by the customer",
    receivedBy: "Received by the customer",
    quoteTitle: "Quote request",
    requestTitle: "Delivery request",
    incidentTitle: "Incident",
    accountTitle: "Customer record created",
  },
  pt: {
    status: {
      PENDING: "Registado",
      CONFIRMED: "Confirmado",
      PICKED_UP: "Recolhido",
      IN_TRANSIT: "Em trânsito",
      OUT_FOR_DELIVERY: "Em entrega",
      DELIVERED: "Entregue",
      RETURNED: "Devolvido",
      CANCELLED: "Cancelado",
    },
    quote: {
      NEW: "Nova",
      IN_PROGRESS: "Em análise",
      QUOTED: "Orçamento enviado",
      WON: "Ganha",
      LOST: "Perdida",
      CANCELLED: "Cancelada",
    },
    request: {
      PENDING: "Submetida",
      REVIEWING: "Em análise",
      QUOTED: "Orçamento enviado",
      ACCEPTED: "Aceite",
      REJECTED: "Recusada",
      COMPLETED: "Tratada",
    },
    incident: {
      OPEN: "Aberto",
      IN_PROGRESS: "Em curso",
      RESOLVED: "Resolvido",
      REJECTED: "Rejeitado",
    },
    sentBy: "Enviada pelo cliente",
    receivedBy: "Recebida pelo cliente",
    quoteTitle: "Pedido de orçamento",
    requestTitle: "Pedido de entrega",
    incidentTitle: "Incidente",
    accountTitle: "Ficha de cliente criada",
  },
};

/** Expédition encore en circulation (ni livrée, ni annulée, ni retournée). */
/**
 * Statuts « en circulation » : le colis est parti mais n'est pas encore remis.
 * `PENDING` et `CONFIRMED` n'en font pas partie (rien n'a encore bougé) ; ils
 * sont signalés comme une action à faire, pas comme un transport en cours.
 */
const IN_TRANSIT = new Set([
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
]);
const CLOSED = new Set(["DELIVERED", "CANCELLED", "RETURNED"]);

const latest = (...values: (string | null | undefined)[]) => {
  const dates = values.filter((value): value is string => Boolean(value));
  if (dates.length === 0) return new Date(0).toISOString();
  return dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0];
};

export type Dossier = {
  stats: DossierStats;
  timeline: DossierEntry[];
  shipments: Shipment[];
  quotes: QuoteRecord[];
  requests: DeliveryRequest[];
  incidents: Incident[];
};

/** Relie et ordonne les enregistrements d'un client. */
export function buildDossier(
  input: {
    customer: Customer;
    shipments: Shipment[];
    quotes: QuoteRecord[];
    requests: DeliveryRequest[];
    incidents: Incident[];
  },
  tone: DossierTone = DOSSIER_TONES.fr,
): Dossier {
  const { customer, shipments, quotes, requests, incidents } = input;

  const sent = shipments.filter((s) => s.sender?.id === customer.id);
  const received = shipments.filter((s) => s.recipient?.id === customer.id);
  const inTransit = shipments.filter(
    (s) => !CLOSED.has(s.status) && IN_TRANSIT.has(s.status),
  );

  // Une seule devise par total : additionner des francs et des dollars
  // donnerait un chiffre faux, et faux de la pire façon — crédible.
  const currency =
    sent.find((s) => s.currency)?.currency ??
    quotes.find((q) => q.currency)?.currency ??
    "USD";
  const billed = sent.reduce(
    (sum, s) => sum + (s.currency === currency ? (s.price ?? 0) : 0),
    0,
  );

  const timeline: DossierEntry[] = [];

  for (const shipment of shipments) {
    const isSender = shipment.sender?.id === customer.id;
    timeline.push({
      id: `shipment-${shipment.id}`,
      kind: "expedition",
      at: latest(shipment.updatedAt, shipment.createdAt),
      title: shipment.trackingNumber,
      detail: [
        isSender ? tone.sentBy : tone.receivedBy,
        shipment.description,
        [shipment.originCity, shipment.destinationCity].filter(Boolean).join(" → "),
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/admin/shipments/${shipment.id}`,
      badge: tone.status[shipment.status] ?? shipment.status,
      tone: CLOSED.has(shipment.status)
        ? shipment.status === "DELIVERED"
          ? "good"
          : "neutral"
        : inTransit.includes(shipment)
          ? "good"
          : "warn",
    });
  }

  for (const quote of quotes) {
    timeline.push({
      id: `quote-${quote.id}`,
      kind: "devis",
      at: latest(quote.updatedAt, quote.createdAt),
      title: quote.reference || tone.quoteTitle,
      detail: [quote.originCity, quote.destinationCity, quote.goodsType]
        .filter(Boolean)
        .join(" · "),
      href: "/admin/quotes",
      badge: tone.quote[quote.status] ?? quote.status,
      tone: quote.status === "WON" ? "good" : "neutral",
    });
  }

  for (const request of requests) {
    timeline.push({
      id: `request-${request.id}`,
      kind: "demande",
      at: latest(request.updatedAt, request.createdAt),
      title: request.description || tone.requestTitle,
      detail: [request.pickupCity, request.recipientCity]
        .filter(Boolean)
        .join(" → "),
      href: "/admin/delivery-requests",
      badge: tone.request[request.status] ?? request.status,
      tone: request.status === "COMPLETED" ? "good" : "neutral",
    });
  }

  for (const incident of incidents) {
    timeline.push({
      id: `incident-${incident.id}`,
      kind: "incident",
      at: latest(incident.updatedAt, incident.createdAt),
      title: incident.trackingNumber || tone.incidentTitle,
      detail: incident.description,
      href: incident.shipmentId
        ? `/admin/shipments/${incident.shipmentId}`
        : "/admin/incidents",
      badge: tone.incident[incident.status] ?? incident.status,
      tone: incident.status === "OPEN" ? "warn" : "neutral",
    });
  }

  timeline.push({
    id: "account",
    kind: "compte",
    at: customer.createdAt,
    title: tone.accountTitle,
    detail: [customer.city, customer.phone].filter(Boolean).join(" · "),
    href: null,
    badge: customer.isActive ? "✓" : "—",
    tone: customer.isActive ? "good" : "neutral",
  });

  timeline.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return {
    stats: {
      shipments: shipments.length,
      sent: sent.length,
      received: received.length,
      inTransit: inTransit.length,
      delivered: shipments.filter((s) => s.status === "DELIVERED").length,
      incidents: incidents.length,
      openIncidents: incidents.filter((i) => i.status === "OPEN").length,
      quotes: quotes.length,
      requests: requests.length,
      pendingRequests: requests.filter((r) =>
        ["PENDING", "REVIEWING"].includes(r.status),
      ).length,
      billed,
      currency,
    },
    timeline,
    shipments,
    quotes,
    requests,
    incidents,
  };
}

/**
 * Vrai si l'enregistrement concerne bien ce client.
 *
 * L'API filtre déjà les expéditions par `customerId`, mais devis, demandes et
 * incidents remontent la file entière. Ce filtre évite d'afficher le dossier
 * d'un autre client par simple voisinage de liste — sur un dossier client,
 * cette erreur-là se paie cher.
 */
export function belongsTo(
  customer: Customer,
  item: {
    customerId?: string | null;
    email?: string | null;
    phone?: string | null;
  },
): boolean {
  const digits = (value: string | null | undefined) =>
    (value ?? "").replace(/\D/g, "");

  if (item.customerId && item.customerId === customer.id) return true;
  if (
    item.email &&
    customer.email &&
    item.email.toLowerCase() === customer.email.toLowerCase()
  ) {
    return true;
  }
  if (item.phone && customer.phone) {
    const a = digits(item.phone);
    const b = digits(customer.phone);
    // Comparaison par les derniers chiffres : « +242 06 417 79 09 » et
    // « 064177909 » désignent la même personne.
    if (a.length >= 6 && b.length >= 6) {
      const tail = Math.min(9, a.length, b.length);
      if (a.slice(-tail) === b.slice(-tail)) return true;
    }
  }
  return false;
}
