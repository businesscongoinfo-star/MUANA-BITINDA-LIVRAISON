import { ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { ShipmentStatus, TERMINAL_STATUSES } from '../common/enums.js';
import {
  asFirestoreService,
  createFakeFirestore,
  type Doc,
} from '../test/fake-firestore.js';
import { notificationsFor } from '../test/notifications-stub.js';
import { AutoStatusService, NEXT_STATUS } from './auto-status.service.js';
import { ShipmentsService, type ShipmentActor } from './shipments.service.js';

/**
 * Avancement automatique et confirmation d'arrivée.
 *
 * La règle métier, telle que rappelée par l'entreprise :
 *
 *  - trois jours sans activité font avancer le colis tout seul — c'est utile,
 *    un dossier déposé puis oublié ne doit pas rester « en attente » ;
 *  - mais **personne ne doit voir un colis « Livré » sans que quelqu'un l'ait
 *    confirmé**. Le statut final déplace les compteurs du tableau de bord
 *    (livraisons, taux, encaissements) et envoie au client la nouvelle qu'il
 *    attend. Il ne peut donc venir que d'une personne autorisée.
 *
 * Les tests ci-dessous verrouillent les deux faces de la règle : la table
 * d'avancement s'arrête à `OUT_FOR_DELIVERY`, et le service refuse un statut
 * final posé par une machine.
 */

const STALE = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000); // 8 jours
const FRESH = new Date(Date.now() - 60 * 60 * 1000); // 1 heure

type Seed = {
  id: string;
  status: ShipmentStatus;
  updatedAt: Date;
};

function harness(seeds: Seed[]) {
  const shipments: Doc[] = seeds.map((seed) => ({
    id: seed.id,
    trackingNumber: `MB-2026-${seed.id.toUpperCase()}`,
    status: seed.status,
    priority: 'STANDARD',
    originCountry: 'CN',
    destinationCountry: 'CG',
    quantity: 1,
    events: [],
    createdAt: new Date(0),
    updatedAt: seed.updatedAt,
  }));

  const fake = createFakeFirestore({
    shipments,
    users: [],
    customers: [],
    agencies: [],
  });
  const firestore = asFirestoreService(fake);
  const service = new ShipmentsService(firestore, notificationsFor(firestore));

  return { fake, shipments: service, auto: new AutoStatusService(service, firestore) };
}

/** Document tel qu'il est réellement en base après une passe. */
function doc(fake: ReturnType<typeof createFakeFirestore>, id: string): Doc {
  const found = fake._dump('shipments').find((row) => row.id === id);
  if (!found) throw new Error(`colis ${id} absent du magasin de test`);
  return found;
}

const stale = (id: string, status: ShipmentStatus): Seed => ({
  id,
  status,
  updatedAt: STALE,
});

beforeEach(() => {
  // La passe ignore le mode démonstration : on veut le chemin Firestore.
  process.env.MB_DATA_BACKEND = 'firestore';
});

describe('AutoStatusService — trois jours sans activité', () => {
  it('fait avancer d’un cran chaque colis stagnant, tant que le dossier reste ouvert', async () => {
    const { fake, auto } = harness([
      stale('a', ShipmentStatus.PENDING),
      stale('b', ShipmentStatus.CONFIRMED),
      stale('c', ShipmentStatus.PICKED_UP),
      stale('d', ShipmentStatus.IN_TRANSIT),
    ]);

    const { advanced } = await auto.runPass();

    expect(advanced).toBe(4);
    expect(doc(fake, 'a').status).toBe(ShipmentStatus.CONFIRMED);
    expect(doc(fake, 'b').status).toBe(ShipmentStatus.PICKED_UP);
    expect(doc(fake, 'c').status).toBe(ShipmentStatus.IN_TRANSIT);
    expect(doc(fake, 'd').status).toBe(ShipmentStatus.OUT_FOR_DELIVERY);
  });

  it('horodate l’événement et le marque « automatique » pour l’historique', async () => {
    const { fake, auto } = harness([stale('a', ShipmentStatus.IN_TRANSIT)]);

    await auto.runPass();

    const events = doc(fake, 'a').events as {
      status: string;
      note: string | null;
      createdById: string | null;
    }[];
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      status: ShipmentStatus.OUT_FOR_DELIVERY,
      note: 'Mise à jour automatique : 3 jours sans activité.',
      createdById: null,
    });
  });

  it('ne confirme JAMAIS l’arrivée : un colis stagnant reste « en cours de livraison »', async () => {
    const { fake, auto } = harness([stale('livraison', ShipmentStatus.OUT_FOR_DELIVERY)]);

    const { advanced } = await auto.runPass();

    expect(advanced).toBe(0);
    const row = doc(fake, 'livraison');
    expect(row.status).toBe(ShipmentStatus.OUT_FOR_DELIVERY);
    // Pas de « Livré » automatique, donc pas de date de livraison et pas de
    // événement : les statistiques du tableau de bord ne bougent pas.
    expect(row.deliveredAt).toBeUndefined();
    expect(row.events).toEqual([]);
  });

  it('ignore les colis dont le dernier mouvement date de moins de trois jours', async () => {
    const { fake, auto } = harness([
      { id: 'recent', status: ShipmentStatus.PENDING, updatedAt: FRESH },
      stale('ancien', ShipmentStatus.PENDING),
    ]);

    const { advanced } = await auto.runPass();

    expect(advanced).toBe(1);
    expect(doc(fake, 'recent').status).toBe(ShipmentStatus.PENDING);
    expect(doc(fake, 'ancien').status).toBe(ShipmentStatus.CONFIRMED);
  });

  it('ne propose aucune transition menant à un statut final', () => {
    const targets = Object.values(NEXT_STATUS);
    expect(targets.some((target) => TERMINAL_STATUSES.has(target))).toBe(false);
  });
});

describe('ShipmentsService — un statut final se confirme à la main', () => {
  const manager: ShipmentActor = { role: 'DELIVERY_MANAGER', countries: [] };

  it('refuse `DELIVERED` venant d’une passe automatique', async () => {
    const { fake, shipments } = harness([
      stale('livraison', ShipmentStatus.OUT_FOR_DELIVERY),
    ]);

    await expect(
      shipments.updateStatus(
        'livraison',
        { status: ShipmentStatus.DELIVERED },
        null,
        { automated: true },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(doc(fake, 'livraison').status).toBe(ShipmentStatus.OUT_FOR_DELIVERY);
    expect(doc(fake, 'livraison').deliveredAt).toBeUndefined();
  });

  it('refuse également `RETURNED` et `CANCELLED` sans intervention humaine', async () => {
    const { shipments } = harness([
      stale('a', ShipmentStatus.IN_TRANSIT),
      stale('b', ShipmentStatus.PICKED_UP),
    ]);

    await expect(
      shipments.updateStatus(
        'a',
        { status: ShipmentStatus.RETURNED },
        null,
        { automated: true },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      shipments.updateStatus(
        'b',
        { status: ShipmentStatus.CANCELLED },
        null,
        { automated: true },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('accepte la même confirmation quand elle vient d’une personne autorisée', async () => {
    const { fake, shipments } = harness([
      stale('livraison', ShipmentStatus.OUT_FOR_DELIVERY),
    ]);

    await shipments.updateStatus(
      'livraison',
      { status: ShipmentStatus.DELIVERED, note: 'Colis remis au destinataire' },
      manager,
    );

    const row = doc(fake, 'livraison');
    expect(row.status).toBe(ShipmentStatus.DELIVERED);
    expect(row.deliveredAt).toBeInstanceOf(Date);
    expect(row.events).toHaveLength(1);
  });
});
