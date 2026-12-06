import { isDemoIdentity } from './auth.guard.js';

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
