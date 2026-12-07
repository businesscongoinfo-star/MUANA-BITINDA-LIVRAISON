import { BadRequestException } from '@nestjs/common';
import type { FirestoreService } from '../firebase/firestore.service.js';
import { DEFAULT_SITE, SiteService, SiteSettingsDto } from './site.service.js';

/**
 * Firestore factice en mémoire, limité à `meta/site`.
 *
 * `SiteService` ne fait que lire et fusionner un document : un faux magasin
 * suffit à couvrir les deux règles qui comptent, et évite de dépendre d'un
 * projet Firebase réel dans les tests.
 */
function fakeFirestore(
  stored: Record<string, unknown> | null,
  ready = true,
): { service: FirestoreService; written: Record<string, unknown>[] } {
  const written: Record<string, unknown>[] = [];
  const client = {
    collection: () => ({
      doc: () => ({
        get: async () => ({
          exists: stored !== null,
          data: () => stored ?? {},
        }),
        set: async (data: Record<string, unknown>, options?: unknown) => {
          written.push({ data, options });
          stored = Object.assign(stored ?? {}, data);
        },
      }),
    }),
  };

  return {
    service: { ready, client } as unknown as FirestoreService,
    written,
  };
}

describe('SiteService', () => {
  it('retombe sur les valeurs par défaut sans document enregistré', async () => {
    const { service } = fakeFirestore(null);
    await expect(new SiteService(service).read()).resolves.toEqual(DEFAULT_SITE);
  });

  it('garde un champ vidé depuis Réglages réellement vide', async () => {
    const { service } = fakeFirestore({
      linkedin: 'https://www.linkedin.com/company/muana-bitinda',
      facebook: '',
      instagram: '',
    });

    const site = await new SiteService(service).read();

    // Un lien social supprimé ne doit pas réapparaître à la lecture.
    expect(site.facebook).toBe('');
    expect(site.instagram).toBe('');
    expect(site.linkedin).toBe(
      'https://www.linkedin.com/company/muana-bitinda',
    );
  });

  it('remplace les identifiants indispensables vides par leur défaut', async () => {
    const { service } = fakeFirestore({ brandName: '  ', email: '' });

    const site = await new SiteService(service).read();

    expect(site.brandName).toBe(DEFAULT_SITE.brandName);
    expect(site.email).toBe(DEFAULT_SITE.email);
    // Le support vide reprend l'adresse de contact.
    expect(site.supportEmail).toBe(DEFAULT_SITE.email);
  });

  it('refuse d’enregistrer quand Firestore est indisponible', async () => {
    const { service } = fakeFirestore(null, false);
    await expect(
      new SiteService(service).update({ phone: '+242 06 000 00 09' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enregistre les coordonnées, y compris Pointe-Noire, puis les relit', async () => {
    const { service, written } = fakeFirestore({});
    const site = await new SiteService(service).update({
      phone: '+242 06 111 11 11',
      phoneSouth: '+242 06 222 22 22',
      facebook: '',
    });

    expect(written).toHaveLength(1);
    expect(site.phone).toBe('+242 06 111 11 11');
    expect(site.phoneSouth).toBe('+242 06 222 22 22');
    expect(site.facebook).toBe('');
  });

  it('rejette un lien social qui n’est pas en https://', async () => {
    const { service, written } = fakeFirestore({});

    await expect(
      new SiteService(service).update({ instagram: 'javascript:alert(1)' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(written).toHaveLength(0);
  });
});

describe('SiteSettingsDto', () => {
  it('accepte le numéro de Pointe-Noire (champ publié par le pied de page)', async () => {
    const { validate } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');
    const dto = plainToInstance(SiteSettingsDto, {
      phone: '+242 06 111 11 11',
      phoneSouth: '+242 06 222 22 22',
    });

    // Le `ValidationPipe` global tourne en `whitelist` + `forbidNonWhitelisted` :
    // un champ absent du DTO ferait échouer l'enregistrement depuis Réglages.
    await expect(validate(dto)).resolves.toHaveLength(0);
  });
});
