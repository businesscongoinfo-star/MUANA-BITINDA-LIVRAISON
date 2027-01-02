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
    await expect(new SiteService(service).read()).resolves.toEqual({
      ...DEFAULT_SITE,
      shortName: 'NATAPHIL',
    });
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

  it('enregistre une liste de contacts de bureaux, sans plafond de nombre', async () => {
    const { service, written } = fakeFirestore({});
    const contacts = [
      { label: 'Brazzaville', phone: '+242 06 111 11 11', whatsapp: '+242 06 111 11 11' },
      { label: 'Pointe-Noire', phone: '+242 06 222 22 22', whatsapp: '+242 06 222 22 22' },
      { label: 'Guangzhou', phone: '+86 138 0000 0000', whatsapp: '' },
      { label: 'Istanbul', phone: '+90 532 000 00 00', whatsapp: '' },
      { label: 'Dubaï', phone: '+971 50 000 0000', whatsapp: '' },
      { label: 'Lagos', phone: '+234 802 000 0000', whatsapp: '' },
    ];

    const site = await new SiteService(service).update({ contacts, facebook: '' });

    expect(written).toHaveLength(1);
    // Six bureaux : la liste n'est pas tronquée.
    expect(site.contacts).toHaveLength(6);
    expect(site.contacts[5].label).toBe('Lagos');
    // Un contact sans WhatsApp reste joignable : le numéro fait office de WhatsApp.
    expect(site.contacts[2].whatsapp).toBe('+86 138 0000 0000');
    // Les champs historiques suivent le premier contact.
    expect(site.phone).toBe('+242 06 111 11 11');
    expect(site.whatsapp).toBe('+242 06 111 11 11');
    expect(site.facebook).toBe('');
  });

  it('refuse une liste de contacts vide', async () => {
    const { service, written } = fakeFirestore({});

    await expect(
      new SiteService(service).update({ contacts: [] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(written).toHaveLength(0);
  });

  it('refuse un numéro de contact illisible', async () => {
    const { service, written } = fakeFirestore({});

    await expect(
      new SiteService(service).update({
        contacts: [{ label: 'Brazzaville', phone: 'appelez-nous' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(written).toHaveLength(0);
  });

  it('convertit un ancien document (phone + phoneSouth) en liste de contacts', async () => {
    const { service } = fakeFirestore({
      phone: '+242 06 111 11 11',
      whatsapp: '+242 06 999 99 99',
      phoneSouth: '+242 06 222 22 22',
      city: 'Brazzaville',
      country: 'Congo',
    });

    const site = await new SiteService(service).read();

    expect(site.contacts).toHaveLength(2);
    expect(site.contacts[0]).toMatchObject({
      label: 'Brazzaville',
      phone: '+242 06 111 11 11',
      whatsapp: '+242 06 999 99 99',
    });
    expect(site.contacts[1]).toMatchObject({
      label: 'Pointe-Noire',
      phone: '+242 06 222 22 22',
    });
  });

  it('retombe sur les contacts par défaut si le document n’en contient aucun d’utilisable', async () => {
    const { service } = fakeFirestore({ contacts: [{ label: '', phone: '' }] });
    const site = await new SiteService(service).read();
    expect(site.contacts).toEqual(DEFAULT_SITE.contacts);
    expect(site.phone).toBe(DEFAULT_SITE.contacts[0].phone);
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
  it('accepte une liste de contacts de bureaux', async () => {
    const { validate } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');
    const dto = plainToInstance(SiteSettingsDto, {
      contacts: [
        { label: 'Brazzaville', phone: '+242 06 111 11 11' },
        { label: 'Guangzhou', phone: '+86 138 0000 0000', whatsapp: '+86 138 0000 0000' },
      ],
    });

    // Le `ValidationPipe` global tourne en `whitelist` + `forbidNonWhitelisted` :
    // un champ absent du DTO ferait échouer l'enregistrement depuis Réglages.
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('accepte les trois langues de la vitrine', async () => {
    const { validate } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');

    for (const locale of ['fr', 'en', 'pt']) {
      const dto = plainToInstance(SiteSettingsDto, { defaultLocale: locale });
      await expect(validate(dto)).resolves.toHaveLength(0);
    }
  });

  it('refuse une langue non prise en charge', async () => {
    const { validate } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');
    const dto = plainToInstance(SiteSettingsDto, { defaultLocale: 'de' });

    // Une langue inconnue laisserait le site sans dictionnaire : le rejet se
    // fait au niveau du DTO, avant toute écriture en base.
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
