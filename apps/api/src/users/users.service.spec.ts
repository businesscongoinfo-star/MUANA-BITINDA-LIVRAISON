import { ForbiddenException, Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersService } from './users.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/** Comptes Firebase simulés : aucune création réelle pendant les tests. */
function accountsStub() {
  return {
    ready: false,
    createAccount: async () => ({ uid: '', created: false }),
  } as never;
}


/**
 * L'écran « Équipe » a renvoyé un 500 en production alors que l'agence et les
 * expéditions s'affichaient. Ces tests verrouillent la lecture de la collection
 * `users` : chaque document a été créé par un chemin différent (amorçage, garde
 * d'authentification, formulaire d'équipe) et ne porte donc pas toujours tous
 * les champs.
 */
describe('UsersService — lecture tolérante des fiches', () => {
  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const users = [
    // Fiche créée par le garde d'authentification : pas de countries.
    {
      id: 'u1',
      email: 'pharmaflowafrica@gmail.com',
      fullName: 'Christian Kufutuka',
      phone: null,
      role: 'ADMIN',
      agencyId: null,
      permissions: [],
      isActive: true,
      uid: 'firebase-1',
      lastConnectionAt: null,
      createdAt: new Date('2026-12-01T10:00:00Z'),
      updatedAt: new Date('2026-12-01T10:00:00Z'),
      searchKey: 'christian kufutuka pharmaflowafrica@gmail.com',
    },
    // Fiche d'amorçage : pas de lastConnectionAt, role inconnu, doublon d'e-mail.
    {
      id: 'u2',
      email: 'ANCIEN@exemple.com',
      fullName: 'Ancien compte',
      // Rôle hérité inconnu du modèle actuel (ancien intitulé métier).
      role: 'CHEF_REGIONAL',
      isActive: true,
    },
    // Document quasi vide (import manuel).
    { id: 'u3' },
  ];

  const mount = () => {
    const fake = createFakeFirestore({
      users: users as never,
      agencies: [
        {
          id: 'a1',
          code: 'BZV',
          name: 'Agence Brazzaville',
          city: 'Brazzaville',
          country: 'CG',
        },
      ] as never,
    });
    return { fake, service: new UsersService(asFirestoreService(fake), accountsStub()) };
  };

  it('liste toutes les fiches, même incomplètes', async () => {
    const { service } = mount();

    const result = await service.findAll({ pageSize: '100' } as never);

    expect(result.meta.total).toBe(3);
    expect(result.data.map((member) => member.id).sort()).toEqual([
      'u1',
      'u2',
      'u3',
    ]);
  });

  it('ne casse pas le tri quand le rôle ou le nom manque', async () => {
    const { service } = mount();

    const result = await service.findAll({ pageSize: '100' } as never);

    // Les rôles connus passent d'abord, les inconnus ensuite (sans exception).
    expect(result.data[0].id).toBe('u1');
  });

  it('normalise les champs absents dans la réponse', async () => {
    const { service } = mount();

    const result = await service.findAll({ pageSize: '100' } as never);
    const empty = result.data.find((member) => member.id === 'u3')!;

    expect(empty.fullName).toBe('Membre sans nom');
    expect(empty.email).toBe('');
    expect(empty.countries).toEqual([]);
    expect(empty.permissions).toEqual([]);
    expect(empty.isActive).toBe(true);
  });

  it('propose un rôle valide pour une valeur héritée inconnue', async () => {
    const { service } = mount();

    const result = await service.findAll({ pageSize: '100' } as never);
    const legacy = result.data.find((member) => member.id === 'u2')!;

    expect(legacy.role).toBe('AGENT');
    // L'e-mail d'origine reste celui de la fiche (pas de casse imposée).
    expect(legacy.email).toBe('ANCIEN@exemple.com');
  });

  it('garde l’e-mail du premier compte et signale les doublons', async () => {
    const fake = createFakeFirestore({
      users: [
        {
          id: 'u1',
          email: 'pharmaflowafrica@gmail.com',
          fullName: 'Christian Kufutuka',
          role: 'ADMIN',
          isActive: true,
        },
        {
          id: 'u2',
          email: 'pharmaflowafrica@gmail.com',
          fullName: 'Doublon',
          role: 'AGENT',
          isActive: true,
        },
      ] as never,
    });
    const service = new UsersService(asFirestoreService(fake), accountsStub());

    const result = await service.findAll({ pageSize: '100' } as never);
    const emails = result.data.map((member) => member.email);

    // Le doublon est conservé mais son e-mail est vidé : le lien par adresse
    // (garde d'authentification) doit rester sans ambiguïté.
    expect(emails.filter((email) => email === 'pharmaflowafrica@gmail.com')).toHaveLength(1);
    expect(emails.filter((email) => email === '')).toHaveLength(1);
  });

  it('n’accorde des droits qu’au super administrateur', async () => {
    const { service } = mount();
    const manager = { memberId: 'autre', superAdmin: false };

    // Un responsable corrige un téléphone et suspend un accès…
    await service.assertCanUpdate('u2', { phone: '+242060000000' }, manager);
    await service.assertCanUpdate('u2', { isActive: false }, manager);
    await service.assertCanUpdate('u2', { agencyId: 'a1' } as never, {
      ...manager,
      canAssign: true,
    });
    // … mais ne distribue ni rôle, ni permission, et ne touche pas à la direction.
    for (const dto of [
      { role: 'SUPER_ADMIN' },
      { permissions: ['users.manage'] },
      { email: 'autre@exemple.com' },
      { countries: ['CD'] },
      { agencyId: 'a1' },
    ]) {
      await expect(
        service.assertCanUpdate('u2', dto as never, manager),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(
      service.assertCanUpdate('u1', { isActive: false }, manager),
    ).rejects.toBeInstanceOf(ForbiddenException);
    // Son propre rôle non plus.
    await expect(
      service.assertCanUpdate('u2', { role: 'SUPER_ADMIN' } as never, {
        memberId: 'u2',
        superAdmin: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('empêche un super administrateur de se retirer lui-même', async () => {
    const { service } = mount();
    const self = { memberId: 'u1', superAdmin: true };

    await expect(
      service.assertCanUpdate('u1', { isActive: false }, self),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assertCanUpdate('u1', { role: 'AGENT' } as never, self),
    ).rejects.toBeInstanceOf(ForbiddenException);
    // Se nommer super administrateur (première mise en route) reste possible.
    await service.assertCanUpdate('u1', { role: 'SUPER_ADMIN' } as never, self);
    await service.assertCanUpdate('u2', { role: 'MANAGER' } as never, self);
    expect(() => service.assertNotSelf('u1', 'u1')).toThrow(ForbiddenException);
  });

  it('rattache l’accès quand l’adresse a déjà un compte client', async () => {
    const { fake } = mount();
    const setPassword = vi.fn(async () => undefined);
    const service = new UsersService(asFirestoreService(fake), {
      ready: true,
      createAccount: async () => ({ uid: '', created: false }),
      findUidByEmail: async () => 'compte-existant',
      setPassword,
    } as never);

    const created = (await service.create({
      email: 'cliente@exemple.com',
      fullName: 'Cliente Embauchée',
    } as never)) as { id: string; accountCreated?: boolean; initialPassword?: string };

    // Sans rattachement, la personne resterait une cliente à la connexion.
    expect(created.accountCreated).toBe(true);
    expect(setPassword).toHaveBeenCalledWith('compte-existant', created.initialPassword);
    const doc = (await fake.collection('users').doc(created.id).get()).data();
    expect(doc?.uid).toBe('compte-existant');

    const again = await service.renewAccess(created.id);
    expect(again.initialPassword).not.toBe(created.initialPassword);
  });
});
