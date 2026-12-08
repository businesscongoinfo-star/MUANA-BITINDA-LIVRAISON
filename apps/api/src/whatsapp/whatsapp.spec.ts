import { describe, expect, it } from 'vitest';
import {
  WHATSAPP_TEMPLATES,
  WHATSAPP_TEXT_MAX,
  consentKeyword,
  hasWhatsappTemplate,
  manualDefaultBody,
  normalizeWhatsappNumber,
  sameWhatsappNumber,
  validWhatsappText,
  type WhatsappShipment,
} from './whatsapp.js';

/**
 * Socle du canal WhatsApp.
 *
 * Ces règles décident si un message part réellement vers un client : un numéro
 * mal normalisé envoie un message dans le vide (et coûte un crédit), un modèle
 * dont les variables changent est refusé en bloc par Meta, et un « STOP »
 * mal détecté fait écrire à un client qu'il n'a jamais pu se désinscrire.
 */

const shipment: WhatsappShipment = {
  id: 'ship-1',
  trackingNumber: 'MB-2026-000123',
  status: 'IN_TRANSIT',
  weightKg: 12.5,
  price: 250,
  currency: 'USD',
  paymentStatus: 'UNPAID',
  originCity: 'Guangzhou',
  originCountry: 'Chine',
  destinationCity: 'Pointe-Noire',
  destinationCountry: 'Congo-Brazzaville',
  transportMode: 'SEA',
  officeName: 'Bureau Pointe-Noire',
  officeCity: 'Pointe-Noire',
  officePhone: '+242 06 000 00 02',
};

const contact = { fullName: 'Jean Mbemba', phone: '+242060000001' };

describe('normalisation des numéros WhatsApp', () => {
  it('accepte un numéro international complet', () => {
    expect(normalizeWhatsappNumber('+242 06 000 00 01')).toBe('+242060000001');
    expect(normalizeWhatsappNumber('+8613800138000')).toBe('+8613800138000');
  });

  it('ajoute l’indicatif du pays pour un numéro local', () => {
    expect(normalizeWhatsappNumber('06 000 00 01', '242')).toBe(
      '+242060000001',
    );
    expect(normalizeWhatsappNumber('060000001', '242')).toBe('+242060000001');
    // Le zéro national est conservé : c'est la forme que WhatsApp reconnaît.
    expect(normalizeWhatsappNumber('+242 06 000 00 01')).toBe(
      normalizeWhatsappNumber('06 000 00 01', '242'),
    );
  });

  it('comprend la forme 00 internationale', () => {
    expect(normalizeWhatsappNumber('00242060000001')).toBe('+242060000001');
    // Trop court pour être un numéro joignable.
    expect(normalizeWhatsappNumber('00123')).toBeNull();
  });

  it('refuse un numéro absent, trop court ou illisible', () => {
    expect(normalizeWhatsappNumber(null)).toBeNull();
    expect(normalizeWhatsappNumber('')).toBeNull();
    expect(normalizeWhatsappNumber('12345')).toBeNull();
    expect(normalizeWhatsappNumber('appelez-moi')).toBeNull();
    // Un numéro international ne commence jamais par zéro.
    expect(normalizeWhatsappNumber('+0242060000001')).toBeNull();
  });

  it('compare deux écritures du même numéro', () => {
    expect(
      sameWhatsappNumber(
        normalizeWhatsappNumber('+242 06 000 00 01'),
        normalizeWhatsappNumber('06 000 00 01'),
      ),
    ).toBe(true);
    expect(
      sameWhatsappNumber(
        normalizeWhatsappNumber('+242 06 000 00 01'),
        normalizeWhatsappNumber('+242 06 555 55 55'),
      ),
    ).toBe(false);
  });
});

describe('gabarits WhatsApp', () => {
  it('couvre les 22 étapes demandées par le cahier des charges', () => {
    // Le point 3 de la demande cite vingt-deux événements ; chacun doit avoir
    // un message dédié, sinon une étape passerait silencieusement.
    const demanded = [
      'RECEIVED_AT_WAREHOUSE',
      'RECEIVED_AT_OFFICE',
      'WEIGHED',
      'PREPARING',
      'AWAITING_GROUPAGE',
      'GROUPAGE_COMPLETED',
      'SHIPMENT_CONFIRMED',
      'DEPARTED',
      'VESSEL_DEPARTED',
      'IN_TRANSIT',
      'ARRIVED_IN_COUNTRY',
      'CUSTOMS_PENDING',
      'READY_FOR_PICKUP',
      'COURIER_ASSIGNED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'DELIVERY_FAILED',
      'RETURNED',
      'PAYMENT_RECEIVED',
      'PAYMENT_DUE',
      'INCIDENT',
      'DELAYED',
    ];
    for (const event of demanded) {
      expect(hasWhatsappTemplate(event), `gabarit manquant : ${event}`).toBe(
        true,
      );
    }
    expect(Object.keys(WHATSAPP_TEMPLATES).length).toBeGreaterThanOrEqual(22);
  });

  it('adresse chaque message au client, avec son numéro de suivi', () => {
    for (const [event, template] of Object.entries(WHATSAPP_TEMPLATES)) {
      const body = template.body(shipment, contact);
      expect(body.length, event).toBeGreaterThan(20);
      expect(body, event).toContain('Jean');
      expect(body.length, event).toBeLessThanOrEqual(WHATSAPP_TEXT_MAX);
    }
  });

  it('produit des variables non vides pour le modèle approuvé de Meta', () => {
    for (const [event, template] of Object.entries(WHATSAPP_TEMPLATES)) {
      const parameters = template.parameters(shipment, contact);
      expect(parameters.length, event).toBeGreaterThan(0);
      for (const value of parameters) {
        expect(value, `${event} : variable vide refusée par Meta`).not.toBe('');
        expect(value.length).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('écrit les messages demandés dans la langue et le ton attendus', () => {
    const pickup = WHATSAPP_TEMPLATES.READY_FOR_PICKUP.body(shipment, contact);
    expect(pickup).toMatch(/disponible/i);
    expect(pickup).toContain('MB-2026-000123');
    expect(pickup).toContain('Bureau Pointe-Noire');

    const departed = WHATSAPP_TEMPLATES.DEPARTED.body(shipment, contact);
    expect(departed).toMatch(/a quitté notre entrepôt/i);
    expect(departed).toMatch(/Maritime/);

    const delivered = WHATSAPP_TEMPLATES.DELIVERED.body(shipment, contact);
    expect(delivered).toMatch(/livré avec succès/i);

    const arrived = WHATSAPP_TEMPLATES.ARRIVED_IN_COUNTRY.body(
      shipment,
      contact,
    );
    expect(arrived).toContain('Congo-Brazzaville');
  });
});

describe('message manuel', () => {
  it('reprend le dossier sans rien demander à l’agent', () => {
    const body = manualDefaultBody(shipment, contact);
    expect(body).toContain('Jean');
    expect(body).toContain('MB-2026-000123');
    expect(body).toContain('Guangzhou');
    expect(body).toContain('Pointe-Noire');
    expect(body).toContain('Bureau Pointe-Noire');
    // Le statut est traduit, pas affiché en code technique.
    expect(body).toContain('en transit');
    expect(body).not.toContain('IN_TRANSIT');
  });

  it('refuse un texte vide ou trop long', () => {
    expect(validWhatsappText('')).toBe(false);
    expect(validWhatsappText('   ')).toBe(false);
    expect(validWhatsappText('a'.repeat(WHATSAPP_TEXT_MAX + 1))).toBe(false);
    expect(validWhatsappText('Bonjour')).toBe(true);
  });
});

describe('consentement', () => {
  it('reconnaît STOP et ses variantes accentuées', () => {
    expect(consentKeyword('STOP')).toBe('opt_out');
    expect(consentKeyword('stop svp')).toBe('opt_out');
    expect(consentKeyword('ARRÊT')).toBe('opt_out');
    expect(consentKeyword('désinscription')).toBe('opt_out');
    expect(consentKeyword('unsubscribe')).toBe('opt_out');
  });

  it('reconnaît START pour revenir', () => {
    expect(consentKeyword('START')).toBe('opt_in');
    expect(consentKeyword('activer')).toBe('opt_in');
  });

  it('ne confond pas une phrase normale avec une désinscription', () => {
    expect(consentKeyword('Bonjour, où est mon colis ?')).toBeNull();
    expect(consentKeyword('Je viens de faire un arrêt à la maison')).toBeNull();
    expect(consentKeyword('')).toBeNull();
  });
});
