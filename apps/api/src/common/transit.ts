import { SiteType } from './enums.js';

/**
 * Modèle de transit inter-bureaux.
 *
 * Une expédition appartient à **un seul dossier** ; ce qui change d'un bureau à
 * l'autre, c'est sa **visibilité**. Cette visibilité se calcule ici, en
 * fonctions pures, pour être testable et impossible à contourner depuis le
 * navigateur : le calcul est fait par le serveur sur des champs stockés en
 * base, jamais sur un paramètre de requête.
 */

/** Modes de transport retenus par l'entreprise. */
export const TransportMode = {
  AIR: 'AIR',
  SEA: 'SEA',
  ROAD: 'ROAD',
  RAIL: 'RAIL',
} as const;
export type TransportMode = (typeof TransportMode)[keyof typeof TransportMode];

export const TRANSPORT_LABELS: Record<TransportMode, string> = {
  AIR: 'Aérien',
  SEA: 'Maritime',
  ROAD: 'Routier',
  RAIL: 'Ferroviaire',
};

/** Niveau de service. */
export const ServiceLevel = {
  STANDARD: 'STANDARD',
  EXPRESS: 'EXPRESS',
} as const;
export type ServiceLevel = (typeof ServiceLevel)[keyof typeof ServiceLevel];

export const SERVICE_LABELS: Record<ServiceLevel, string> = {
  STANDARD: 'Standard',
  EXPRESS: 'Express',
};

/**
 * Statut d'une étape d'itinéraire.
 *
 * `ANNOUNCED` est capital : le dossier a été **transmis** au bureau (il le
 * voit, il peut le préparer), mais le colis n'est pas physiquement arrivé.
 * Seule une confirmation de réception le passe à `RECEIVED` — c'est la
 * distinction demandée au point 10 du cahier des charges.
 */
export const StopStatus = {
  /** Bureau prévenu, colis pas encore parti. */
  ANNOUNCED: 'ANNOUNCED',
  /** Colis physiquement dans les murs (départ effectif). */
  DEPARTED: 'DEPARTED',
  /** Colis reçu et contrôlé par le bureau d'arrivée. */
  RECEIVED: 'RECEIVED',
  /** Étape transférée vers le bureau suivant. */
  TRANSFERRED: 'TRANSFERRED',
  /** Étape soldée (livraison ou clôture). */
  CLOSED: 'CLOSED',
} as const;
export type StopStatus = (typeof StopStatus)[keyof typeof StopStatus];

/**
 * Rubriques du tableau de bord d'un bureau.
 *
 * Elles se déduisent du statut du colis et de la position de l'appelant dans
 * l'itinéraire ; aucune n'est stockée, pour éviter qu'un compteur ne diverge
 * de la réalité des dossiers.
 */
export const OFFICE_BUCKETS = [
  'INCOMING',
  'PREPARING',
  'IN_TRANSIT',
  'ARRIVED',
  'TO_RECEIVE',
  'READY_FOR_PICKUP',
  'TO_DELIVER',
  'DELIVERED',
  'INCIDENTS',
] as const;
export type OfficeBucket = (typeof OFFICE_BUCKETS)[number];

export const BUCKET_LABELS: Record<OfficeBucket, string> = {
  INCOMING: 'Expéditions entrantes',
  PREPARING: 'Expéditions en préparation',
  IN_TRANSIT: 'Expéditions en transit',
  ARRIVED: 'Expéditions arrivées',
  TO_RECEIVE: 'Colis à réceptionner',
  READY_FOR_PICKUP: 'Colis disponibles au retrait',
  TO_DELIVER: 'Colis à livrer',
  DELIVERED: 'Colis livrés',
  INCIDENTS: 'Incidents et réclamations',
};

/** Champs d'un colis utiles au calcul de visibilité. */
export type VisibilityFields = {
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
  /** Bureaux autorisés à voir le dossier (calculé par le serveur). */
  officeIds?: string[] | null;
  /** Bureaux par lesquels le colis passe, dans l'ordre. */
  itinerary?: string[] | null;
  createdById?: string | null;
};

/**
 * Bureaux concernés par un colis.
 *
 * Règle : le bureau de départ, le bureau d'arrivée et toutes les étapes
 * intermédiaires déclarées. C'est ce qui permet à Dubaï de voir un colis
 * Chine → Nigeria qui doit y transiter, sans que Le Caire (jamais cité) ne le
 * voie.
 */
export function computeOfficeIds(input: {
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
  itinerary?: (string | null | undefined)[] | null;
}): string[] {
  const ids = [
    input.originAgencyId,
    ...(input.itinerary ?? []),
    input.destinationAgencyId,
  ].filter((id): id is string => Boolean(id));

  return [...new Set(ids)];
}

/**
 * Le colis est-il dans le périmètre d'un bureau ?
 *
 * Un colis enregistré **sans** bureau de départ connu mais avec un bureau
 * d'arrivée reste visible par l'arrivée : c'est exactement le cas qui
 * manquait (dossier invisible au Congo).
 */
export function visibleToOffice(
  shipment: VisibilityFields,
  agencyId: string | null | undefined,
): boolean {
  if (!agencyId) return false;
  if (shipment.originAgencyId === agencyId) return true;
  if (shipment.destinationAgencyId === agencyId) return true;
  if ((shipment.officeIds ?? []).includes(agencyId)) return true;
  if ((shipment.itinerary ?? []).includes(agencyId)) return true;
  return false;
}

/**
 * Position du bureau dans le trajet : `ORIGIN`, `TRANSIT` ou `DESTINATION`.
 *
 * Elle décide des actions proposées (réceptionner, réexpédier, livrer) et de
 * la rubrique dans laquelle le colis apparaît.
 */
export function officeRole(
  shipment: VisibilityFields,
  agencyId: string | null | undefined,
): 'ORIGIN' | 'TRANSIT' | 'DESTINATION' | null {
  if (!agencyId) return null;
  if (shipment.destinationAgencyId === agencyId) return 'DESTINATION';
  if (shipment.originAgencyId === agencyId) return 'ORIGIN';
  if ((shipment.itinerary ?? []).includes(agencyId)) return 'TRANSIT';
  if ((shipment.officeIds ?? []).includes(agencyId)) return 'TRANSIT';
  return null;
}

/** Statut d'une étape pour un bureau donné (`null` si le bureau n'y figure pas). */
export function stopFor(
  stops: { agencyId: string; status: StopStatus }[] | null | undefined,
  agencyId: string | null | undefined,
): { agencyId: string; status: StopStatus } | null {
  if (!agencyId) return null;
  return (stops ?? []).find((stop) => stop.agencyId === agencyId) ?? null;
}

/**
 * Rubriques dans lesquelles un colis apparaît **pour un bureau**.
 *
 * Plusieurs rubriques à la fois sont possibles (un colis à réceptionner est
 * aussi une expédition arrivée) : l'interface les affiche comme des vues, pas
 * comme des états exclusifs.
 *
 * Le bureau de départ ne voit jamais son propre colis comme « arrivé » : la
 * position dans le trajet compte autant que le statut.
 */
export function bucketsFor(
  shipment: {
    status: string;
    originAgencyId?: string | null;
    destinationAgencyId?: string | null;
    officeIds?: string[] | null;
    itinerary?: string[] | null;
    stops?: { agencyId: string; status: StopStatus }[] | null;
    hasIncident?: boolean;
  },
  agencyId: string | null | undefined,
): OfficeBucket[] {
  if (!visibleToOffice(shipment, agencyId)) return [];

  const buckets: OfficeBucket[] = [];
  if (shipment.hasIncident) buckets.push('INCIDENTS');

  const status = shipment.status;
  if (status === 'DELIVERED') {
    buckets.push('DELIVERED');
    return buckets;
  }
  if (status === 'RETURNED' || status === 'CANCELLED') {
    return buckets;
  }

  const role = officeRole(shipment, agencyId);
  const stop = stopFor(shipment.stops, agencyId);

  // Bureau de départ : il prépare et expédie, il ne réceptionne pas.
  if (role === 'ORIGIN') {
    if (
      stop?.status === 'DEPARTED' ||
      stop?.status === 'TRANSFERRED' ||
      stop?.status === 'CLOSED' ||
      status === 'IN_TRANSIT' ||
      status === 'OUT_FOR_DELIVERY'
    ) {
      buckets.push('IN_TRANSIT');
    } else {
      buckets.push('PREPARING');
    }
    return buckets;
  }

  // Dossier transmis mais colis pas encore physiquement là.
  if (!stop || stop.status === 'ANNOUNCED') {
    buckets.push('INCOMING');
    if (status === 'IN_TRANSIT' || status === 'PICKED_UP') {
      buckets.push('IN_TRANSIT');
    }
    return buckets;
  }

  if (stop.status === 'DEPARTED') {
    buckets.push('IN_TRANSIT');
    if (role === 'TRANSIT') buckets.push('TO_RECEIVE');
    return buckets;
  }

  if (stop.status === 'TRANSFERRED') {
    buckets.push('IN_TRANSIT');
    return buckets;
  }

  if (stop.status === 'RECEIVED') {
    buckets.push('ARRIVED');
    if (role === 'TRANSIT') {
      buckets.push('PREPARING');
    } else if (status === 'OUT_FOR_DELIVERY') {
      buckets.push('TO_DELIVER');
    } else if (status === 'IN_TRANSIT') {
      buckets.push('TO_RECEIVE');
    } else {
      buckets.push('READY_FOR_PICKUP');
    }
    return buckets;
  }

  return buckets;
}

/**
 * Le bureau doit-il être prévenu à la création du dossier ?
 *
 * Oui pour tous ceux de l'itinéraire, sauf le bureau d'origine qui vient de
 * saisir le colis : lui notifier sa propre action ne sert à rien.
 */
export function recipientOfficesToNotify(input: {
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
  itinerary?: (string | null | undefined)[] | null;
}): string[] {
  return computeOfficeIds(input).filter((id) => id !== input.originAgencyId);
}

/**
 * Type de site acceptable comme destination d'un colis.
 *
 * Un point de collecte partenaire peut recevoir, un siège aussi (livraison
 * sur place) ; en revanche on n'envoie pas un colis « vers » un centre de
 * transit sans destination finale : cela créerait un dossier orphelin.
 */
export function isDestinationSiteType(type: string | null | undefined): boolean {
  if (!type) return true; // agences historiques sans type
  return type !== SiteType.TRANSIT_HUB;
}
