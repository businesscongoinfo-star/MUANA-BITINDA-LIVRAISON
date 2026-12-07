import { describe, expect, it } from 'vitest';
import { NewsletterService } from './newsletter.service.js';
import type { MailerService } from '../notifications/mailer.service.js';
import type { FirestoreService } from '../firebase/firestore.service.js';

/**
 * Newsletter : les règles qui protègent le client.
 *
 * On teste l'audience (dédoublonnage, désinscription, e-mail manquant), le
 * contenu du message (lien de désinscription) et le fait qu'un envoi sans
 * confirmation ne parte pas.
 */

const service = () =>
  new NewsletterService({} as FirestoreService, {
    send: async () => ({ channel: "email", status: "sent", provider: "test" }),
  } as unknown as MailerService);

describe('NewsletterService', () => {
  it('écarte les clients sans e-mail valide et dédoublonne les adresses', async () => {
    const audience = await service().audience();
    expect(audience.total).toBeGreaterThan(0);
    expect(audience.total).toBeLessThanOrEqual(50);

    const emails = audience.recipients.map((r) => r.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((email) => email.includes("@"))).toBe(true);
  });

  it('n’envoie rien et annonce l’audience quand `send` est absent', async () => {
    const result = await service().send({
      subject: 'Nouveaux départs',
      body: 'Bonjour, un départ hebdomadaire est ajouté.',
    });

    expect(result.simulated).toBe(true);
    expect(result.sent).toBe(0);
    expect(result.audience).toBeGreaterThan(0);
  });

  it('ajoute le lien de désinscription dans le HTML et le texte', async () => {
    const preview = await service().preview({
      subject: 'Tarifs de janvier',
      body: 'Nos tarifs évoluent.\n\nMerci de votre confiance.',
    });

    expect(preview.html).toContain('/newsletter/desinscription?client=');
    expect(preview.text).toContain('Désinscription :');
    expect(preview.html).toContain('Tarifs de janvier');
    // Deux paragraphes distincts.
    expect(preview.html.match(/<p style="margin:0 0 14px/g)?.length).toBe(2);
  });

  it('refuse un envoi sans destinataire joignable', async () => {
    await expect(
      service().send({
        subject: 'Test',
        body: 'Message de test suffisamment long.',
        recipientIds: ['client-inexistant'],
      }),
    ).rejects.toThrow(/Aucun destinataire/);
  });
});
