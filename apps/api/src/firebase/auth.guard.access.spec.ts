import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { FirebaseAuthGuard, StaffOnlyGuard } from './auth.guard.js';
import type { RequestUser } from './auth.guard.js';

/**
 * Qui entre, et avec quels droits.
 *
 * Le cas qui compte : un fournisseur (ou un client) possède un jeton Firebase
 * parfaitement valide mais aucune fiche dans `users`. Il doit pouvoir ouvrir
 * ses propres routes, et **jamais** celles de l'entreprise.
 */

const request = (token?: string) =>
  ({
    headers: token ? { authorization: `Bearer ${token}` } : {},
    user: undefined,
  }) as unknown as {
    headers: Record<string, string>;
    user?: RequestUser;
  };

const context = (req: unknown) =>
  ({
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;

const authWith = (decoded: { uid?: string; email?: string; name?: string }) =>
  ({
    verifyIdToken: async () => decoded,
    findMember: async () => null,
    touchLastConnection: async () => undefined,
  }) as never;

/** Base simulée : `docs` décrit les fiches existantes (aucune par défaut). */
const firestoreWith = (docs: unknown[] = []) =>
  ({
    ready: true,
    newId: () => 'id-nouveau',
    client: {
      collection: () => ({
        limit: () => ({
          get: async () => ({
            docs: docs.map((data) => ({ get: (k: string) => (data as never)[k] })),
          }),
        }),
        doc: () => ({ set: async () => undefined }),
        where: () => ({
          limit: () => ({ get: async () => ({ empty: true, docs: [] }) }),
        }),
      }),
    },
  }) as never;

const firestoreReady = firestoreWith();

describe('FirebaseAuthGuard — comptes extérieurs', () => {
  it('refuse une requête sans jeton', async () => {
    const guard = new FirebaseAuthGuard(authWith({}), firestoreReady);
    await expect(guard.canActivate(context(request()))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('admet un compte sans fiche équipe, sans aucun droit', async () => {
    const req = request('jeton');
    const guard = new FirebaseAuthGuard(
      authWith({ uid: 'u-vendeur', email: 'v@exemple.cd', name: 'Vendeur' }),
      // Un administrateur existe déjà : l'amorçage est fermé.
      firestoreWith([{ uid: 'u-admin', email: 'patron@exemple.cd' }]),
    );

    await expect(guard.canActivate(context(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({
      uid: 'u-vendeur',
      role: 'CUSTOMER',
      permissions: [],
      memberId: null,
      external: true,
    });
  });

  it('le tout premier compte devient administrateur (amorçage)', async () => {
    const req = request('jeton');
    const guard = new FirebaseAuthGuard(
      authWith({ uid: 'u-premier', email: 'patron@exemple.cd' }),
      firestoreWith(),
    );

    await expect(guard.canActivate(context(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ uid: 'u-premier', role: 'SUPER_ADMIN' });
  });

  it('un ancien compte ne devient jamais personnel, même s’il arrive après', async () => {
    const req = request('jeton');
    const guard = new FirebaseAuthGuard(
      authWith({ uid: 'u-tardif', email: 'tardif@exemple.cd' }),
      firestoreWith([{ uid: 'u-admin', email: 'patron@exemple.cd' }]),
    );

    await expect(guard.canActivate(context(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ role: 'CUSTOMER', external: true, permissions: [] });
  });

  it('refuse une base absente : impossible de vérifier les accès', async () => {
    const guard = new FirebaseAuthGuard(
      authWith({ uid: 'u1' }),
      { ready: false } as never,
    );
    await expect(guard.canActivate(context(request('jeton')))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('un compte extérieur ne passe pas une route du personnel', async () => {
    const guard = new StaffOnlyGuard();
    const external = { user: { uid: 'u', role: 'CUSTOMER', permissions: [], external: true } };
    expect(() => guard.canActivate(context(external))).toThrow(ForbiddenException);
  });

  it('un membre du personnel passe la route du personnel', () => {
    const guard = new StaffOnlyGuard();
    const staff = { user: { uid: 'u', role: 'AGENT', permissions: [] } };
    expect(guard.canActivate(context(staff))).toBe(true);
  });
});
