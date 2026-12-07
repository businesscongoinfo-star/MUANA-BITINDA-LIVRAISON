import { describe, expect, it } from 'vitest';
import { encodeQr } from './qr.js';

/**
 * Le QR part chez le client : une matrice fausse ne se voit pas à l'œil nu
 * mais rend le code illisible. On verrouille donc la taille, la présence des
 * motifs de repère et la stabilité de l'encodage.
 */
describe('encodeQr', () => {
  it('encode un numéro de suivi en version 1 (21 modules)', () => {
    const { size, modules } = encodeQr('MB-2026-000006');

    expect(size).toBe(21);
    expect(modules).toHaveLength(size);
    expect(modules.every((row) => row.length === size)).toBe(true);
  });

  it('dessine les trois motifs de repère (coins) et la zone claire', () => {
    const { size, modules } = encodeQr('MB-2026-000006');
    // Repère haut-gauche : 7 modules sombres sur la première ligne.
    expect(modules[0].slice(0, 7).every(Boolean)).toBe(true);
    // Repère haut-droit.
    expect(modules[0].slice(size - 7).every(Boolean)).toBe(true);
    // Repère bas-gauche.
    expect(modules[size - 1].slice(0, 7).every(Boolean)).toBe(true);
    // Module clair isolé séparant les repères.
    expect(modules[7][7]).toBe(false);
  });

  it('grandit avec la charge utile (lien de suivi complet)', () => {
    const short = encodeQr('MB-2026-000006');
    const long = encodeQr(
      'https://muanabitinda.site/suivi?numero=MB-2026-000006',
    );

    expect(long.size).toBeGreaterThan(short.size);
    expect((long.size - 17) % 4).toBe(0);
  });

  it('est déterministe et distingue deux numéros', () => {
    expect(encodeQr('MB-2026-000006').modules).toEqual(
      encodeQr('MB-2026-000006').modules,
    );
    expect(encodeQr('MB-2026-000006').modules).not.toEqual(
      encodeQr('MB-2026-000007').modules,
    );
  });
});
