import { describe, expect, it } from 'vitest';
import { buildReceiptPdf, type ReceiptData } from './receipt-pdf.js';

const data: ReceiptData = {
  trackingNumber: 'MB-2026-000042',
  createdAt: new Date('2026-12-05T09:30:00Z'),
  status: 'PENDING',
  description: '2 cartons de pièces détachées',
  quantity: 2,
  weightKg: 12.5,
  price: 85,
  currency: 'USD',
  paymentStatus: 'UNPAID',
  senderName: 'Établissement Mbuyi SARL',
  senderPhone: '+242 06 000 00 11',
  recipientName: 'Sarah Ilunga',
  recipientPhone: '+242 06 000 00 22',
  originCity: 'Brazzaville',
  destinationCity: 'Pointe-Noire',
  expectedAt: new Date('2026-12-07T09:30:00Z'),
};

describe('buildReceiptPdf', () => {
  const pdf = buildReceiptPdf(data);
  const text = pdf.toString('latin1');

  it('produit un PDF 1.4 bien terminé', () => {
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Type /Catalog');
  });

  it('publie une table d’index cohérente (openers lisibles)', () => {
    const startxref = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    const offsets = [...text.matchAll(/(\d{10}) 00000 n/g)].map((match) =>
      Number(match[1]),
    );
    expect(offsets.length).toBeGreaterThanOrEqual(6);
    offsets.forEach((offset, index) => {
      expect(text.slice(offset, offset + 20)).toContain(`${index + 1} 0 obj`);
    });
  });

  it('porte le numéro de suivi et les deux parties', () => {
    expect(text).toContain('MB-2026-000042');
    expect(text).toContain('Sarah Ilunga');
    // Accents conservés en Latin-1 (WinAnsi), pas translittérés.
    expect(text).toContain('Établissement Mbuyi SARL');
  });

  it('imprime les accents (WinAnsi) au lieu de les perdre', () => {
    const french = buildReceiptPdf({
      ...data,
      originCity: 'Brazzaville',
      description: 'Colis fragiles — dédouanement',
    }).toString('latin1');

    expect(french).toContain('REÇU DE DÉPÔT');
    expect(french).toContain('EXPÉDITEUR');
    expect(french).toContain('dédouanement');
  });

  it('dessine le QR code de suivi et le lien en clair', () => {
    const withQr = buildReceiptPdf({
      ...data,
      siteUrl: 'https://muanabitinda.site',
    }).toString('latin1');

    // Une centaine de modules noirs au moins : le QR n'est pas un carré vide.
    expect([...withQr.matchAll(/ re f/g)].length).toBeGreaterThan(100);
    expect(withQr).toContain(
      'https://muanabitinda.site/suivi?numero=MB-2026-000042',
    );
  });

  it('échappe les parenthèses d’une description libre', () => {
    const escaped = buildReceiptPdf({
      ...data,
      description: 'Colis (fragile) \\ vérifié',
    }).toString('latin1');
    expect(escaped).toContain('Colis \\(fragile\\)');
  });
});
