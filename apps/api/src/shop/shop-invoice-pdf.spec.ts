import { describe, expect, it } from 'vitest';
import { buildInvoicePdf, invoiceNumber } from './shop-invoice-pdf.js';

/**
 * La facture est un PDF écrit à la main : on vérifie ce qui compte vraiment
 * pour un vendeur — un fichier lisible par un lecteur PDF, avec ses lignes et
 * ses totaux, et des accents français correctement encodés (WinAnsi).
 */
describe('buildInvoicePdf', () => {
  const pdf = buildInvoicePdf({
    number: 'FAC-2026-0042',
    reference: 'CMD-2026-0042',
    createdAt: new Date('2026-12-05T10:00:00Z'),
    vendorName: 'Épicerie Mbemba',
    vendorCity: 'Brazzaville',
    vendorPhone: '+242 06 000 00 01',
    vendorEmail: 'contact@mbemba.cg',
    customerName: 'Chantal Okemba',
    customerPhone: '+242 06 000 00 02',
    customerCity: 'Pointe-Noire',
    customerAddress: 'Rue des Manguiers',
    lines: [
      { name: 'Huile de palme 5 L', quantity: 2, unitPriceCents: 1500, lineTotalCents: 3000 },
      { name: 'Savon de Marseille', quantity: 1, unitPriceCents: 450, lineTotalCents: 450 },
    ],
    subtotalCents: 3450,
    deliveryCents: 500,
    totalCents: 3950,
    currency: 'XAF',
    status: 'NEW',
    note: 'Retrait dès demain matin.',
  });

  it('produit un PDF 1.4 bien formé', () => {
    expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect(pdf.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
    // Une table xref par objet : sans elle, certains lecteurs refusent le fichier.
    const text = pdf.toString('latin1');
    expect(text).toContain('xref');
    expect(text).toContain('trailer');
    expect(text).toContain('/MediaBox [0 0 595 842]');
  });

  it('reprend les montants et le client', () => {
    const text = pdf.toString('latin1');
    expect(text).toContain('FAC-2026-0042');
    expect(text).toContain('Chantal Okemba');
    expect(text).toContain('Huile de palme 5 L');
    // Les centimes sont convertis en unités monétaires à virgule.
    expect(text).toContain('39,50 XAF');
  });

  it('garde les accents français en Latin-1', () => {
    const text = pdf.toString('latin1');
    expect(text).toContain('FACTURE');
    // « Épicerie » apparaît en majuscules dans l'en-tête.
    expect(text).toContain('\xc9PICERIE MBEMBA');
  });

  it('numérote la facture à partir de la commande', () => {
    expect(invoiceNumber('CMD-2026-0042')).toBe('FAC-2026-0042');
    expect(invoiceNumber('AB-12')).toBe('FAC-AB-12');
  });
});
