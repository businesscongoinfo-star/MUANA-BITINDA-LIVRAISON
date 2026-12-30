import { describe, expect, it } from 'vitest';
import { anonymousPreview, maskTracking, withoutPhoneEndings } from './public-tracking.js';

const shipment = {
  trackingNumber: 'MB-2026-000123',
  status: 'IN_TRANSIT',
  description: 'Médicaments',
  originCity: 'Kinshasa',
  sender: { city: 'Kinshasa', phoneEnding: '4411' },
  recipient: { city: 'Lubumbashi', phoneEnding: '7788' },
  contactEnding: '7788',
  events: [{ status: 'CREATED', createdAt: 'x', note: 'Appeler Paul', location: 'Gombe' }],
};

describe('suivi public', () => {
  it('ne renvoie jamais la fin du téléphone, second facteur du suivi vérifié', () => {
    const json = JSON.stringify(withoutPhoneEndings(shipment));
    expect(json).not.toMatch(/7788|4411|Ending/);
    expect(json).toContain('MB-2026-000123');
    expect(json).toContain('Lubumbashi');
  });

  it('l’aperçu de l’accueil ne permet pas de retrouver le colis', () => {
    const json = JSON.stringify(anonymousPreview(shipment));
    expect(json).not.toMatch(/000123|7788|Médicaments|Paul|Gombe/);
    expect(json).toContain('Kinshasa');
    expect(maskTracking('MB-2026-000123')).toBe('MB-2026-••••23');
  });
});
