import { describe, expect, it } from 'vitest';
import { phoneDigits, samePhone } from './phone.js';

describe('phoneDigits', () => {
  it('ignore les espaces, les tirets et l’indicatif pays', () => {
    expect(phoneDigits('+242 06 000 00 01')).toBe('060000001');
    expect(phoneDigits('06-000-00-01')).toBe('060000001');
    expect(phoneDigits('242060000001')).toBe('060000001');
  });

  it('conserve un numéro national plus court', () => {
    expect(phoneDigits('06 000 00 01')).toBe('060000001');
    expect(phoneDigits('12345')).toBe('12345');
  });

  it('renvoie une chaîne vide pour un numéro absent', () => {
    expect(phoneDigits(null)).toBe('');
    expect(phoneDigits(undefined)).toBe('');
    expect(phoneDigits('  ')).toBe('');
  });
});

describe('samePhone', () => {
  it('reconnaît la même ligne écrite différemment', () => {
    expect(samePhone('+242 06 000 00 01', '060000001')).toBe(true);
    expect(samePhone('060000001', '+242060000001')).toBe(true);
  });

  it('distingue deux lignes différentes', () => {
    expect(samePhone('+242 06 000 00 01', '+242 06 000 00 02')).toBe(false);
  });

  it('ne conclut rien sur un numéro trop court', () => {
    expect(samePhone('123', '123')).toBe(false);
    expect(samePhone(null, null)).toBe(false);
  });
});
