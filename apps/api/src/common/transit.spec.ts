import { describe, expect, it } from 'vitest';
import {
  bucketsFor,
  computeOfficeIds,
  officeRole,
  recipientOfficesToNotify,
  visibleToOffice,
  isDestinationSiteType,
  type StopStatus,
} from './transit.js';

/**
 * Modèle de transit inter-bureaux.
 *
 * Ces fonctions décident **qui voit quoi** : elles sont testées sans base,
 * parce qu'une erreur ici ouvre (ou ferme) un dossier à un bureau entier.
 */

const GUANGZHOU = 'ag-gz';
const YIWU = 'ag-yw';
const DUBAI = 'ag-dubai';
const LAGOS = 'ag-lagos';
const BRAZZAVILLE = 'ag-bzv';

const cnToCg = {
  originAgencyId: GUANGZHOU,
  destinationAgencyId: BRAZZAVILLE,
  itinerary: [],
};

describe('computeOfficeIds — bureaux concernés', () => {
  it('réunit départ, étapes et arrivée, sans doublon', () => {
    expect(
      computeOfficeIds({
        originAgencyId: GUANGZHOU,
        itinerary: [DUBAI, LAGOS, DUBAI],
        destinationAgencyId: BRAZZAVILLE,
      }),
    ).toEqual([GUANGZHOU, DUBAI, LAGOS, BRAZZAVILLE]);
  });

  it('ne retient rien sans bureau renseigné', () => {
    expect(computeOfficeIds({})).toEqual([]);
  });
});

describe('visibleToOffice — qui voit le dossier', () => {
  it('l’arrivée voit un colis qui n’a pas de bureau de départ', () => {
    // Cas réel : colis saisi sans agence de départ (facultative avant la
    // vague 4). Il doit quand même apparaître à Brazzaville.
    expect(
      visibleToOffice(
        { originAgencyId: null, destinationAgencyId: BRAZZAVILLE },
        BRAZZAVILLE,
      ),
    ).toBe(true);
  });

  it('un bureau hors itinéraire ne voit rien', () => {
    expect(visibleToOffice(cnToCg, YIWU)).toBe(false);
    expect(visibleToOffice(cnToCg, null)).toBe(false);
  });

  it('un bureau de transit déclaré voit le dossier', () => {
    expect(
      visibleToOffice(
        { ...cnToCg, itinerary: [DUBAI], officeIds: [GUANGZHOU, DUBAI, BRAZZAVILLE] },
        DUBAI,
      ),
    ).toBe(true);
  });
});

describe('officeRole — position dans le trajet', () => {
  it('distingue départ, transit et arrivée', () => {
    const shipment = { ...cnToCg, itinerary: [DUBAI] };
    expect(officeRole(shipment, GUANGZHOU)).toBe('ORIGIN');
    expect(officeRole(shipment, DUBAI)).toBe('TRANSIT');
    expect(officeRole(shipment, BRAZZAVILLE)).toBe('DESTINATION');
    expect(officeRole(shipment, LAGOS)).toBeNull();
  });
});

describe('bucketsFor — rubriques du tableau de bord', () => {
  const stop = (status: StopStatus) => ({ agencyId: BRAZZAVILLE, status });

  it('dossier seulement transmis : « entrantes », pas « à réceptionner »', () => {
    const buckets = bucketsFor(
      { status: 'PENDING', ...cnToCg, stops: [stop('ANNOUNCED')] },
      BRAZZAVILLE,
    );
    expect(buckets).toContain('INCOMING');
    expect(buckets).not.toContain('TO_RECEIVE');
    expect(buckets).not.toContain('ARRIVED');
  });

  it('dossier transmis sans étape enregistrée : il apparaît quand même', () => {
    // Compatibilité : les colis créés avant la vague 4 n'ont pas de `stops`.
    const buckets = bucketsFor({ status: 'IN_TRANSIT', ...cnToCg }, BRAZZAVILLE);
    expect(buckets).toContain('INCOMING');
  });

  it('colis physiquement reçu : « arrivées » puis disponibilité', () => {
    const buckets = bucketsFor(
      { status: 'CONFIRMED', ...cnToCg, stops: [stop('RECEIVED')] },
      BRAZZAVILLE,
    );
    expect(buckets).toContain('ARRIVED');
    expect(buckets).toContain('READY_FOR_PICKUP');
  });

  it('colis en cours de livraison : « à livrer »', () => {
    const buckets = bucketsFor(
      { status: 'OUT_FOR_DELIVERY', ...cnToCg, stops: [stop('RECEIVED')] },
      BRAZZAVILLE,
    );
    expect(buckets).toContain('TO_DELIVER');
  });

  it('colis livré : une seule rubrique, plus de relance', () => {
    expect(
      bucketsFor({ status: 'DELIVERED', ...cnToCg, stops: [stop('CLOSED')] }, BRAZZAVILLE),
    ).toEqual(['DELIVERED']);
  });

  it('un incident ajoute la rubrique réclamations sans masquer le reste', () => {
    const buckets = bucketsFor(
      { status: 'IN_TRANSIT', ...cnToCg, hasIncident: true },
      BRAZZAVILLE,
    );
    expect(buckets).toContain('INCIDENTS');
    expect(buckets).toContain('INCOMING');
  });

  it('le bureau de départ prépare, il ne « reçoit » pas', () => {
    const buckets = bucketsFor(
      { status: 'PENDING', ...cnToCg, stops: [{ agencyId: GUANGZHOU, status: 'ANNOUNCED' }] },
      GUANGZHOU,
    );
    expect(buckets).toEqual(['PREPARING']);
  });
});

describe('recipientOfficesToNotify — notification interne', () => {
  it('prévient l’arrivée et les étapes, jamais le bureau de départ', () => {
    expect(
      recipientOfficesToNotify({
        originAgencyId: GUANGZHOU,
        itinerary: [DUBAI],
        destinationAgencyId: BRAZZAVILLE,
      }),
    ).toEqual([DUBAI, BRAZZAVILLE]);
  });
});

describe('isDestinationSiteType', () => {
  it('refuse un centre de transit comme destination finale', () => {
    expect(isDestinationSiteType('TRANSIT_HUB')).toBe(false);
    expect(isDestinationSiteType('WAREHOUSE')).toBe(true);
    expect(isDestinationSiteType(null)).toBe(true);
  });
});
