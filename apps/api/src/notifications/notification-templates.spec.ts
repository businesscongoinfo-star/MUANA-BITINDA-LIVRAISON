import { describe, expect, it } from 'vitest';
import {
  accountWelcomeEmail,
  shipmentEmail,
  teamCredentialsEmail,
  type ShipmentForMessage,
} from './notification-templates.js';

/**
 * Modèles d'e-mails client.
 *
 * Le pied de message portait un numéro en dur (`+243 …`, indicatif de la RDC) :
 * le client rappelait un numéro qui n'existe pas. On vérifie donc les
 * coordonnées, en plus du contenu utile (suivi, reçu, montant).
 */

const shipment: ShipmentForMessage = {
  id: 'demo',
  trackingNumber: 'MB-2026-000042',
  status: 'PENDING',
  priority: 'STANDARD',
  description: '2 cartons',
  price: 185000,
  currency: 'XAF',
  paymentStatus: 'UNPAID',
  quantity: 2,
  expectedAt: new Date('2026-12-20'),
  createdAt: new Date('2026-12-06'),
  originCity: 'Guangzhou',
  destinationCity: 'Brazzaville',
  recipientName: 'Sarah Ilunga',
  recipientPhone: '+242 06 123 45 67',
  senderName: 'NATAPHIL GLOBAL LOGISTICS',
};

const recipient = {
  fullName: 'Sarah Ilunga',
  email: 'sarah@example.com',
  phone: '+242 06 123 45 67',
};

const owner = {
  fullName: 'NATAPHIL GLOBAL LOGISTICS',
  email: 'businesscongo.info@gmail.com',
  phone: '+242 06 000 00 01',
};

describe('shipmentEmail', () => {
  it('affiche le numéro de suivi et le lien de suivi', () => {
    const mail = shipmentEmail(shipment, recipient, owner);

    expect(mail.subject).toContain('MB-2026-000042');
    expect(mail.text).toContain('MB-2026-000042');
    expect(mail.html).toContain('/suivi?numero=MB-2026-000042');
  });

  it('n’expose plus l’ancien indicatif +243 dans le pied de message', () => {
    const mail = shipmentEmail(shipment, recipient, owner);

    expect(mail.text).not.toContain('+243');
    expect(mail.html).not.toContain('+243');
    expect(mail.text).toContain('+242 06 000 00 01');
  });

  it('formate le montant en franc CFA et le trajet', () => {
    const mail = shipmentEmail(shipment, recipient, owner);

    expect(mail.text).toContain('185');
    expect(mail.text).toContain('FCFA');
    expect(mail.text).toContain('Guangzhou → Brazzaville');
  });

  it('mentionne le reçu PDF quand il est joint', () => {
    const mail = shipmentEmail(shipment, recipient, { attachReceipt: true });

    expect(mail.text).toContain('Reçu PDF joint');
  });
});

describe('présentation du message', () => {
  it('intègre le QR code en image jointe (cid) à côté du numéro', () => {
    const mail = shipmentEmail(shipment, recipient, { attachReceipt: true });

    expect(mail.html).toContain('src="cid:qr"');
    expect(mail.html).toContain('Scannez le QR code');
  });

  it('publie les coordonnées de support en pied de message', () => {
    const mail = shipmentEmail(shipment, recipient, owner);

    expect(mail.html).toContain('contact@muanabitinda.site');
    expect(mail.html).toContain('/aide');
    expect(mail.html).toContain('Agence centrale');
  });
});


describe('e-mails de compte', () => {
  it('accueil client : e-mail, rappel du mot de passe et lien de connexion', () => {
    const mail = accountWelcomeEmail({ fullName: 'Sarah Ilunga', email: 'sarah@example.com' });

    expect(mail.subject).toContain('identifiants');
    expect(mail.html).toContain('sarah@example.com');
    expect(mail.html).toContain('/login?espace=client');
    expect(mail.text).toContain('sarah@example.com');
    expect(mail.html).toContain('contact@muanabitinda.site');
  });

  it('membre d’équipe : identifiants initiaux et lien espace personnel', () => {
    const mail = teamCredentialsEmail({
      fullName: 'Paul Mavoungou',
      email: 'paul@nataphil.cg',
      password: 'MotDePasse-2026',
    });

    expect(mail.html).toContain('paul@nataphil.cg');
    expect(mail.html).toContain('MotDePasse-2026');
    expect(mail.html).toContain('/login?espace=personnel');
    expect(mail.text).toContain('MotDePasse-2026');
  });
});
