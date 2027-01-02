import { afterEach, describe, expect, it, vi } from 'vitest';
import { brandLogoPath, brandName, brandShort, setBrand } from '../common/brand.js';
import { ALL_FEATURES, FeatureGate, featureEnabled, setFeatures } from '../common/features.js';
import { composeMail } from '../notifications/mail-layout.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { IntegrationsService } from './integrations.service.js';
import { MonerailsService } from '../payments/monerails.service.js';
import { SiteService } from './site.service.js';

const build = () => {
  const fake = createFakeFirestore();
  const firestore = asFirestoreService(fake) as never;
  return { fake, site: new SiteService(firestore), integrations: new IntegrationsService(firestore) };
};

afterEach(() => {
  setBrand({ name: '' , short: 'NATAPHIL' });
  setFeatures(ALL_FEATURES);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('identité de la plateforme', () => {
  it('le nouveau nom et le logo arrivent jusque dans les e-mails', async () => {
    const { site } = build();
    await site.update({ brandName: 'Natafi & Fils' });
    expect([brandName(), brandShort()]).toEqual(['Natafi & Fils', 'Natafi']);
    const mail = () => composeMail({ subject: 'Bonjour', paragraphs: ['Texte'] });
    expect(mail().html).toContain('Natafi &amp; Fils');
    expect(mail().html).toContain('/brand/icon-192.png');

    const saved = await site.saveLogo(Buffer.from('image'), 'image/png');
    expect(saved.logoVersion).toMatch(/^[0-9a-f]{12}$/);
    expect((await site.readLogo()).buffer.toString()).toBe('image');
    expect(mail().html).toContain(brandLogoPath()!);
    // Changer le téléphone ne doit pas faire perdre le logo.
    expect((await site.update({ shortName: 'NTF' })).logoVersion).toBe(saved.logoVersion);
    expect(brandShort()).toBe('NTF');

    await site.removeLogo();
    expect(brandLogoPath()).toBeNull();
    await expect(site.readLogo()).rejects.toThrow('Aucun logo');
  });
});

describe('modules du site', () => {
  it('coupe un module sans toucher aux autres, puis le rouvre', async () => {
    const { site } = build();
    const gate = new (FeatureGate('shop'))();
    expect(gate.canActivate({} as never)).toBe(true);
    const { features } = await site.updateFeatures({ shop: false });
    expect(features).toEqual({ ...ALL_FEATURES, shop: false });
    expect(() => gate.canActivate({} as never)).toThrow('La boutique est fermée');
    expect(featureEnabled('quotes')).toBe(true);
    await site.updateFeatures({ shop: true });
    expect(gate.canActivate({} as never)).toBe(true);
  });

  it('une base muette ne rouvre pas un module coupé', async () => {
    const { site } = build();
    await site.updateFeatures({ quotes: false });
    const broken = new SiteService({
      ready: true,
      client: { collection: () => { throw new Error('panne'); } },
    } as never);
    await broken.read();
    expect(featureEnabled('quotes')).toBe(false);
  });
});

describe('passerelle de paiement', () => {
  it('la clé saisie remplace celle du serveur, et l’interrupteur coupe les nouveaux paiements', async () => {
    vi.stubEnv('MONERAIL_KEY', 'mr_test_serveur');
    vi.stubEnv('MONERAIL_WEBHOOK_SECRET', 'secret-serveur');
    const { integrations } = build();
    const gateway = new MonerailsService(integrations);
    await gateway.refresh();
    expect([gateway.key, gateway.webhookSecret]).toEqual(['mr_test_serveur', 'secret-serveur']);

    await integrations.savePayment({ apiKey: 'mr_live_ecran', webhookSecret: '' });
    await gateway.refresh();
    expect(gateway.key).toBe('mr_live_ecran');
    // Le secret du serveur ne vaut pas pour la clé de l'écran.
    expect(gateway.webhookSecret).toBe('');
    expect(gateway.gatewayStatus()).toMatchObject({ source: 'settings', live: true, enabled: true });
    expect(JSON.stringify(gateway.gatewayStatus())).not.toContain('mr_live_ecran');

    await integrations.savePayment({ enabled: false });
    await gateway.refresh();
    expect([gateway.configured, gateway.accepting, gateway.methods().configured]).toEqual([true, false, false]);
    expect(gateway.key).toBe('mr_live_ecran');
  });

  it('distingue une clé refusée d’un service muet', async () => {
    const gateway = new MonerailsService();
    const answer = vi.fn(async () => ({ ok: false, status: 401 }));
    vi.stubGlobal('fetch', answer);
    expect(await gateway.checkKey('mr_live_x')).toBe('refused');
    answer.mockRejectedValueOnce(new Error('réseau'));
    expect(await gateway.checkKey('mr_live_x')).toBe('unreachable');
  });
});

describe('boîte SMTP saisie à l’écran', () => {
  it('sert de fournisseur sans jamais montrer le mot de passe', async () => {
    const { integrations } = build();
    const email = { provider: 'smtp' as const, apiKey: 'mot-de-passe', fromEmail: 'contact@exemple.cg' };
    await expect(integrations.update({ email })).rejects.toThrow('serveur SMTP');
    const status = await integrations.update({ email: { ...email, host: 'smtp.exemple.cg', port: 465 } });
    expect(status.email).toMatchObject({ configured: true, provider: 'smtp', source: 'settings' });
    expect(JSON.stringify(status)).not.toContain('mot-de-passe');
    expect((await integrations.mailConfig()).transports[0]).toMatchObject({
      kind: 'smtp', host: 'smtp.exemple.cg', secure: true, user: 'contact@exemple.cg', pass: 'mot-de-passe',
    });
  });
});
