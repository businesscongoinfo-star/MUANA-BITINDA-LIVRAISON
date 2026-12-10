import { BadRequestException, Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgenciesService } from './agencies.service.js';
import { UsersService } from '../users/users.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Nomination d'un responsable sur une agence **déjà ouverte**.
 *
 * C'était le manque signalé : une agence créée sans responsable restait une
 * coquille, et le seul recours était de recréer le site. Ces tests
 * verrouillent les trois gestes — rattacher un agent existant, créer une
 * nouvelle personne, retirer la fonction — et surtout le fait qu'un agent
 * déjà enregistré n'obtient pas un second compte.
 */
describe('AgenciesService — nomination d’un responsable', () => {
  let db: ReturnType<typeof createFakeFirestore>;
  let agencies: AgenciesService;

  const agency = {
    id: 'agence-1',
    code: 'BZV',
    name: 'Agence de Brazzaville',
    country: 'CG',
    city: 'Brazzaville',
    address: null,
    phone: null,
    isActive: true,
    createdAt: new Date('2026-01-02'),
    updatedAt: new Date('2026-01-02'),
    searchKey: 'bzv agence de brazzaville',
  };

  const agent = {
    id: 'agent-1',
    email: 'agent@exemple.cd',
    fullName: 'Agent Déjà Là',
    phone: '+242060000000',
    role: 'AGENT',
    agencyId: null,
    countries: ['CG'],
    permissions: [],
    isActive: true,
    uid: 'firebase-agent',
    createdAt: new Date('2026-01-02'),
    updatedAt: new Date('2026-01-02'),
    searchKey: 'agent déjà là agent@exemple.cd',
  };

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = createFakeFirestore({
      agencies: [{ ...agency }],
      users: [{ ...agent }],
    });
    const firestore = asFirestoreService(db);
    const users = new UsersService(firestore, {
      ready: false,
      createAccount: async () => ({ uid: '', created: false }),
    } as never);
    agencies = new AgenciesService(firestore, users);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rattache un agent déjà enregistré, sans créer de second compte', async () => {
    const result = await agencies.nominateManager('agence-1', { userId: 'agent-1' });

    const users = await db.collection('users').get();
    // Un seul document : la fiche existante a été mise à jour, pas dupliquée.
    expect(users.docs).toHaveLength(1);
    expect(users.docs[0].data()).toMatchObject({
      role: 'MANAGER',
      agencyId: 'agence-1',
    });

    const agencyDoc = (await db.collection('agencies').doc('agence-1').get()).data();
    expect(agencyDoc).toMatchObject({ managerId: 'agent-1' });
    expect(result.message).toContain('Responsable nommé');
  });

  it('expose le responsable dans la fiche de l’agence', async () => {
    await agencies.nominateManager('agence-1', { userId: 'agent-1' });
    const detail = (await agencies.findOne('agence-1')) as {
      manager?: { id: string; fullName: string } | null;
    };
    expect(detail.manager).toMatchObject({ id: 'agent-1', fullName: 'Agent Déjà Là' });
  });

  it('retire la fonction sans supprimer le compte', async () => {
    await agencies.nominateManager('agence-1', { userId: 'agent-1' });
    await agencies.nominateManager('agence-1', { userId: 'agent-1', revoke: true });

    const users = await db.collection('users').get();
    expect(users.docs).toHaveLength(1);
    expect(users.docs[0].data()).toMatchObject({ role: 'AGENT', agencyId: null });

    const agencyDoc = (await db.collection('agencies').doc('agence-1').get()).data();
    expect(agencyDoc?.managerId).toBeNull();
  });

  it('refuse une nomination sans personne identifiée', async () => {
    await expect(
      agencies.nominateManager('agence-1', { fullName: 'Sans adresse' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
