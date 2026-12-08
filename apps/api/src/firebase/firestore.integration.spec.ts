import { beforeEach, describe, expect, it } from 'vitest';
import { ShipmentStatus } from '../common/enums.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { AgenciesService } from '../agencies/agencies.service.js';
import { UsersService } from '../users/users.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { seedFirestore } from './firestore.seed.js';
import { notificationsFor } from '../test/notifications-stub.js';
import { demoUsers } from '../common/demo-users.js';

/** Comptes Firebase simulés : aucune création réelle pendant les tests. */
function accountsStub() {
  return {
    ready: false,
    createAccount: async () => ({ uid: '', created: false }),
  } as never;
}


/**
 * Parcours complet sur Firestore (simulé) : amorçage, lecture, écriture,
 * filtres multi-pays et statistiques. Ces tests couvrent le chemin utilisé en
 * production, distinct du mode démonstration.
 */
describe('Firestore — parcours complet', () => {
  let fake: ReturnType<typeof createFakeFirestore>;
  let shipments: ShipmentsService;
  let customers: CustomersService;
  let agencies: AgenciesService;
  let users: UsersService;

  beforeEach(async () => {
    process.env.MB_DATA_BACKEND = 'firestore';
    fake = createFakeFirestore();
    const service = asFirestoreService(fake);
    shipments = new ShipmentsService(service, notificationsFor(service));
    customers = new CustomersService(service);
    agencies = new AgenciesService(service, users);
    users = new UsersService(service, accountsStub());

    await seedFirestore(service.client);
  });

  it('amorce les données une seule fois (idempotent)', async () => {
    const first = await shipments.stats();
    expect(first.total).toBe(5);
    expect(first.customers).toBe(4);
    expect(first.agencies).toBe(2);

    const again = await seedFirestore(asFirestoreService(fake).client);
    expect(again.alreadySeeded).toBe(true);
    expect((await shipments.stats()).total).toBe(5);
  });

  it('relit les dates en Date et expose les relations', async () => {
    const list = await shipments.findAll({ pageSize: '5' } as never);
    expect(list.data).toHaveLength(5);

    const shipment = list.data[0];
    expect(shipment.createdAt).toBeInstanceOf(Date);
    expect(shipment.sender).toMatchObject({ fullName: expect.any(String) });
    expect(shipment.originAgency).toMatchObject({ city: expect.any(String) });
  });

  it('crée un colis international et incrémente le numéro de suivi', async () => {
    const created = await shipments.create({
      senderId: '33333333-3333-4333-8333-333333333331',
      recipientId: '33333333-3333-4333-8333-333333333332',
      originCountry: 'CG',
      destinationCountry: 'CD',
      originCity: 'Brazzaville',
      destinationCity: 'Kinshasa',
      // Depuis la vague 4, un colis sans bureau de destination est refusé :
      // l'enregistrement doit désigner le bureau qui remettra le colis.
      destinationAgencyId: '22222222-2222-4222-8222-222222222222',
      description: 'Colis test Firestore',
      price: 150,
    } as never);

    expect(created.trackingNumber).toMatch(/^MB-\d{4}-\d{6}$/);
    expect(created.originCountry).toBe('CG');
    expect(created.destinationCountry).toBe('CD');
    expect(created.status).toBe(ShipmentStatus.PENDING);

    const all = await shipments.findAll({} as never);
    expect(all.meta.total).toBe(6);
  });

  it('filtre les expéditions par pays de départ et d’arrivée', async () => {
    await shipments.create({
      senderId: '33333333-3333-4333-8333-333333333331',
      recipientId: '33333333-3333-4333-8333-333333333332',
      originCountry: 'CG',
      destinationCountry: 'CD',
      destinationAgencyId: '22222222-2222-4222-8222-222222222222',
      description: 'Brazzaville → Kinshasa',
      price: 90,
    } as never);

    const fromCongo = await shipments.findAll({ originCountry: 'CG' } as never);
    expect(fromCongo.meta.total).toBe(1);

    const toCongo = await shipments.findAll({ destinationCountry: 'CD' } as never);
    expect(toCongo.meta.total).toBe(6);
  });

  it('fait avancer le statut et journalise un événement horodaté', async () => {
    const list = await shipments.findAll({ status: 'PENDING' } as never);
    const target = list.data[0];

    const updated = await shipments.updateStatus(target.id, {
      status: ShipmentStatus.CONFIRMED,
      location: 'Brazzaville',
      note: 'Pris en charge au dépôt',
    });

    const events = (updated as unknown as { events: { location: string }[] }).events;
    expect(events.at(-1)).toMatchObject({ location: 'Brazzaville' });

    const detail = await shipments.findOne(target.id);
    const detailEvents = (detail as unknown as { events: { status: string }[] }).events;
    expect(detailEvents.at(-1)?.status).toBe(ShipmentStatus.CONFIRMED);
  });

  it('refuse une transition invalide en base', async () => {
    const list = await shipments.findAll({ status: 'DELIVERED' } as never);
    await expect(
      shipments.updateStatus(list.data[0].id, { status: ShipmentStatus.IN_TRANSIT }),
    ).rejects.toThrow(/impossible/);
  });

  it('agrège les statistiques par pays', async () => {
    await shipments.create({
      senderId: '33333333-3333-4333-8333-333333333331',
      recipientId: '33333333-3333-4333-8333-333333333332',
      originCountry: 'CG',
      destinationCountry: 'FR',
      destinationAgencyId: '11111111-1111-4111-8111-111111111111',
      description: 'Export France',
      price: 200,
    } as never);

    const stats = await shipments.stats();
    expect(stats.total).toBe(6);
    expect(stats.revenue).toBe(390);
    const france = stats.byCountry.find((row) => row.code === 'FR');
    expect(france?.count).toBe(1);
  });

  it('crée un membre avec rôle, pays et permissions', async () => {
    const created = await users.create({
      email: 'agent.cg@muanabitinda.cg',
      fullName: 'Agent Pointe-Noire',
      role: 'AGENT',
      countries: ['cg', 'cd'],
      permissions: ['shipments.create'],
    } as never);

    expect(created.countries).toEqual(['CG', 'CD']);
    expect(created.permissions).toEqual(['shipments.create']);

    const overview = await users.overview();
    // Le jeu de départ grandit avec les rôles livrés (dont le super
    // administrateur de la vague 5) : on compare au jeu réel plus le membre
    // créé ci-dessus, pas à un chiffre figé qui casse à chaque vague.
    expect(overview.total).toBe(demoUsers().length + 1);
    expect(overview.byCountry.find((row) => row.code === 'CG')?.count).toBeGreaterThan(0);
  });

  it('refuse un email déjà utilisé', async () => {
    await expect(
      users.create({
        email: 'admin@muanabitinda.cd',
        fullName: 'Doublon',
      } as never),
    ).rejects.toThrow(/déjà/);
  });

  it('crée une agence et refuse un code dupliqué', async () => {
    const created = await agencies.create({
      code: 'pnr',
      name: 'Agence Pointe-Noire',
      country: 'cg',
      city: 'Pointe-Noire',
    } as never);

    expect(created).toMatchObject({ code: 'PNR', country: 'CG' });

    await expect(
      agencies.create({
        code: 'PNR',
        name: 'Doublon',
        city: 'Pointe-Noire',
      } as never),
    ).rejects.toThrow(/déjà utilisé/);

    const list = await agencies.findAll({ country: 'CG' } as never);
    expect(list.meta.total).toBe(1);
  });

  it('crée un client et le retrouve par recherche', async () => {
    await customers.create({
      fullName: 'Société Kongo Transit',
      phone: '+242 06 000 00 00',
      city: 'Brazzaville',
    } as never);

    const found = await customers.findAll({ search: 'kongo' } as never);
    expect(found.meta.total).toBe(1);
    expect(found.data[0].counts).toEqual({ sent: 0, received: 0 });
  });
});
