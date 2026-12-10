import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { assertStaff, isDemoIdentity, type AuthenticatedRequest } from './auth.guard.js';

/**
 * Ces fiches sont semées avec le jeu de démonstration et n'ont jamais de `uid`.
 * Elles ne doivent pas empêcher le premier vrai compte de devenir administrateur.
 */
describe('isDemoIdentity', () => {
  it('reconnaît les adresses du jeu de démonstration', () => {
    expect(isDemoIdentity('admin@muanabitinda.cd')).toBe(true);
    expect(isDemoIdentity('livreur@muanabitinda.cd')).toBe(true);
  });

  it('ignore tout le reste, y compris les valeurs absentes', () => {
    expect(isDemoIdentity('businesscongo.info@gmail.com')).toBe(false);
    expect(isDemoIdentity('contact@muanabitinda.cd.evil.com')).toBe(false);
    expect(isDemoIdentity(null)).toBe(false);
    expect(isDemoIdentity(undefined)).toBe(false);
  });
});

describe('assertStaff', () => {
  const request = (user?: unknown) =>
    ({ user }) as unknown as AuthenticatedRequest;

  it('laisse passer un membre du personnel', () => {
    expect(() =>
      assertStaff(
        request({ uid: 'u1', role: 'AGENT', permissions: [], external: false }),
      ),
    ).not.toThrow();
  });

  it('refuse un compte extérieur, même sans permission demandée', () => {
    // Un fournisseur ou un client possède un jeton valide : sans ce refus, il
    // ouvrirait la liste des colis ou le carnet clients.
    expect(() =>
      assertStaff(
        request({ uid: 'u2', role: 'CUSTOMER', permissions: [], external: true }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('refuse une requête sans utilisateur', () => {
    expect(() => assertStaff(request(undefined))).toThrow(UnauthorizedException);
  });
});
