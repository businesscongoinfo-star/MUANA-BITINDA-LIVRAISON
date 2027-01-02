import { describe, expect, it, vi } from 'vitest';
import { NewsletterService } from './newsletter.service.js';
import type { MailerService } from '../notifications/mailer.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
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
    expect(preview.text).toContain('Se désinscrire :');
    expect(preview.html).toContain('Tarifs de janvier');
    // Deux paragraphes distincts.
    expect(preview.html.match(/<p style="margin:0 0 16px/g)?.length).toBe(2);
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


describe('NewsletterService — envoi en tâche de fond et annonce du site', () => {
  function build() {
    const fake = createFakeFirestore();
    const mailer = {
      send: vi.fn(async (_message: unknown) => ({
        channel: 'email' as const,
        status: 'sent' as const,
        provider: 'test',
      })),
    };
    const service = new NewsletterService(
      asFirestoreService(fake) as never,
      mailer as never,
    );
    return { service, fake, mailer };
  }

  it('répond immédiatement (file d’attente) puis livre tous les messages', async () => {
    const { service, mailer } = build();
    const result = await service.send({
      subject: 'Nouvelle liaison',
      body: 'Une nouvelle liaison hebdomadaire est ouverte.',
      send: true,
    });

    // La réponse ne bloque pas sur N envois SMTP.
    expect(result.queued).toBe(true);
    expect(result.simulated).toBe(false);

    await service.drain();
    expect(mailer.send).toHaveBeenCalled();
    expect(mailer.send.mock.calls.length).toBe(result.audience);
  });

  it('publie l’annonce dès la campagne réelle, jamais pour une simulation', async () => {
    const { service } = build();
    expect(await service.announcement()).toBeNull();

    // Simulation : rien ne s'affiche sur le site.
    await service.send({ subject: 'Simulation', body: 'Message de simulation suffisant.' });
    await service.drain();
    expect(await service.announcement()).toBeNull();

    // Envoi réel : l'annonce devient la dernière campagne publiée.
    const first = await service.send({
      subject: 'Première annonce',
      body: 'Le premier message publié aux clients.',
      send: true,
    });
    await service.drain();
    const afterFirst = await service.announcement();
    expect(afterFirst?.subject).toBe('Première annonce');
    expect(afterFirst?.id).toBe(first.campaignId);
    expect(afterFirst?.createdAt).toBeTruthy();

    // La campagne suivante prend la place (la plus récente gagne) — un
    // milliseconde d'écart suffit à trancher dans le test.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await service.send({
      subject: 'Seconde annonce',
      body: 'Le second message publié aux clients.',
      send: true,
    });
    await service.drain();
    expect((await service.announcement())?.subject).toBe('Seconde annonce');
  });

  it('archive le compte rendu final (envoyés / échecs)', async () => {
    const { service, fake } = build();
    const result = await service.send({
      subject: 'Bilan',
      body: 'Message de bilan suffisamment long pour le test.',
      send: true,
    });
    await service.drain();

    const rows = fake._dump('meta');
    const doc = rows.find((row) =>
      String(row.id ?? '').includes(result.campaignId),
    ) as { sent?: number; status?: string } | undefined;
    expect(doc).toBeTruthy();
    expect(doc?.status).toBe('done');
    expect(doc?.sent).toBe(result.audience);
  });
});

describe('NewsletterService — listes, inscription et campagnes', () => {
  const message = { subject: 'Nouveau départ', body: 'Un départ de plus chaque semaine.' };
  const setup = () => {
    const fake = createFakeFirestore({
      shop_vendors: [
        { id: 'v1', name: 'Maison Kongo', status: 'ACTIVE', ownerEmail: 'grace@exemple.cg' },
        { id: 'v2', name: 'Fermée', status: 'SUSPENDED', ownerEmail: 'ferme@exemple.cg' },
      ],
    });
    const send = vi.fn(async (_message: { to: string; text: string }) => ({
      channel: 'email' as const,
      status: 'sent' as const,
      provider: 'test',
    }));
    const service = new NewsletterService(asFirestoreService(fake) as never, { send } as never);
    return { fake, send, service };
  };

  it('écrit aux boutiques ouvertes, et la désinscription les retire', async () => {
    const { service, send } = setup();
    await service.send({ ...message, audiences: ['shops'], send: true });
    await service.drain();
    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual(['grace@exemple.cg']);
    expect(send.mock.calls[0][0].text).toContain(encodeURIComponent('shop:v1'));
    await service.unsubscribe('shop:v1', 'c1');
    expect((await service.audience(undefined, ['shops'])).total).toBe(0);
  });

  it('un visiteur ne reçoit rien avant d’avoir confirmé son adresse', async () => {
    const { service, send } = setup();
    await service.subscribe(' Paul@Exemple.cg ');
    expect((await service.audience()).groups.subscribers).toBe(0);
    // Deuxième demande dans l'heure : pas de deuxième e-mail.
    await service.subscribe('paul@exemple.cg');
    expect(send).toHaveBeenCalledTimes(1);
    const [, id, code] = send.mock.calls[0][0].text.match(/id=(\w+)&code=(\w+)/)!;
    await expect(service.confirm(id, 'faux')).rejects.toThrow('plus valable');
    await service.confirm(id, code);
    const audience = await service.audience(undefined, ['subscribers']);
    expect(audience.recipients.map((row) => row.email)).toEqual(['paul@exemple.cg']);
  });

  it('garde l’historique, retire l’annonce et supprime une campagne', async () => {
    const { service } = setup();
    await service.send({ ...message, audiences: ['shops'], send: true });
    await service.drain();
    const [campaign] = await service.campaigns();
    expect(campaign).toMatchObject({ subject: 'Nouveau départ', sent: 1, status: 'done', announce: true });
    expect((await service.announcement())?.subject).toBe('Nouveau départ');
    await service.setAnnounce(campaign.id, false);
    expect(await service.announcement()).toBeNull();
    await service.removeCampaign(campaign.id);
    expect(await service.campaigns()).toEqual([]);
    await expect(service.removeCampaign(campaign.id)).rejects.toThrow('introuvable');
  });
});
