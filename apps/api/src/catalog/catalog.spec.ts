import { describe, expect, it } from 'vitest';
import { DestinationsService, flagOf } from './destinations.service.js';
import { DEFAULT_FAQ, FaqService } from './faq.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Catalogue de la vitrine.
 *
 * Ce qui est vérifié ici est exactement ce que le site affichera :
 *  - une destination n'apparaît que si un site y est actif (jamais un couloir
 *    annoncé sans exploitation réelle) ;
 *  - aucune donnée interne (responsable, volumes) ne sort de l'API ;
 *  - la FAQ est administrable, ordonnée, et retirer une question ne la
 *    détruit pas.
 */

const fake = () =>
  createFakeFirestore({
    countries: [
      { id: 'c1', code: 'cn', name: 'Chine', isActive: true },
      { id: 'c2', code: 'CG', name: 'Congo', isActive: true },
      { id: 'c3', code: 'FR', name: 'France', isActive: false },
    ],
    cities: [
      { id: 'v1', country: 'CN', name: 'Guangzhou', isActive: true },
      { id: 'v2', country: 'CN', name: 'Yiwu', isActive: true },
      { id: 'v3', country: 'CG', name: 'Brazzaville', isActive: true },
      { id: 'v4', country: 'FR', name: 'Paris', isActive: true },
    ],
    agencies: [
      {
        id: 's1',
        code: 'CAN',
        name: 'Entrepôt Guangzhou',
        type: 'WAREHOUSE',
        country: 'CN',
        city: 'Guangzhou',
        address: 'Baiyun',
        phone: '+86 1',
        email: 'can@example.com',
        hours: '8h-18h',
        isActive: true,
      },
      {
        id: 's2',
        code: 'BZV',
        name: 'Agence Brazzaville',
        type: 'AGENCY',
        country: 'CG',
        city: 'Brazzaville',
        isActive: true,
      },
      {
        id: 's3',
        code: 'FER',
        name: 'Agence fermée',
        type: 'AGENCY',
        country: 'CN',
        city: 'Yiwu',
        isActive: false,
      },
    ],
  });

const service = () =>
  new DestinationsService(asFirestoreService(fake()) as never);

describe('DestinationsService', () => {
  it('ne publie que les pays actifs et conserve leurs villes', async () => {
    const { countries } = await service().publication();

    const codes = countries.map((country) => country.code);
    expect(codes).toEqual(['CN', 'CG']); // Chine avant Congo (ordre alphabétique)
    // La France est désactivée : elle ne doit pas apparaître du tout.
    expect(codes).not.toContain('FR');
  });

  it('marque desservie uniquement une ville où un site actif est ouvert', async () => {
    const { countries } = await service().publication();
    const china = countries.find((country) => country.code === 'CN')!;

    const guangzhou = china.cities.find((city) => city.name === 'Guangzhou')!;
    const yiwu = china.cities.find((city) => city.name === 'Yiwu')!;

    expect(guangzhou.served).toBe(true);
    // Yiwu n'a qu'une agence désactivée : la ville reste listée mais non
    // desservie, le site ne la présentera pas comme une destination active.
    expect(yiwu.served).toBe(false);
  });

  it('signale un entrepôt pour le stockage et le groupage', async () => {
    const { countries } = await service().publication();
    const guangzhou = countries
      .find((country) => country.code === 'CN')!
      .cities.find((city) => city.name === 'Guangzhou')!;

    expect(guangzhou.warehouse).toBe(true);
  });

  it('n’expose jamais de donnée interne dans la projection publique', async () => {
    const { countries } = await service().publication();
    const site = countries
      .find((country) => country.code === 'CN')!
      .cities.flatMap((city) => city.sites)[0];

    expect(Object.keys(site).sort()).toEqual(['code', 'name', 'type']);
  });

  it('renvoie une liste vide quand le réseau n’est pas renseigné', async () => {
    const empty = createFakeFirestore();
    const result = await new DestinationsService(
      asFirestoreService(empty) as never,
    ).publication();

    expect(result.source).toBe('vide');
    expect(result.countries).toEqual([]);
  });

  it('publie les coordonnées des bureaux, sans les sites fermés', async () => {
    const { data } = await service().offices();

    expect(data.map((office) => office.code)).toEqual(['BZV', 'CAN']);
    expect(data.find((office) => office.code === 'CAN')!.flag).toBe('🇨🇳');
  });

  it('calcule le drapeau depuis le code pays, sans table à maintenir', () => {
    expect(flagOf('cg')).toBe('🇨🇬');
    expect(flagOf('AE')).toBe('🇦🇪');
    expect(flagOf('inconnu')).toBe('🌍');
  });
});

describe('FaqService', () => {
  it('sert les neuf questions de démarrage quand la base est vide', async () => {
    const list = await new FaqService(asFirestoreService(createFakeFirestore()) as never).list();

    expect(list).toHaveLength(DEFAULT_FAQ.length);
    expect(list).toHaveLength(11);
    expect(list.every((entry) => entry.question.endsWith('?'))).toBe(true);
    expect(list.every((entry) => entry.answer.length > 40)).toBe(true);
  });

  it('ajoute une question administrable et la rend publique', async () => {
    const store = createFakeFirestore();
    const faq = new FaqService(asFirestoreService(store) as never);

    const created = await faq.create({
      question: 'Livrez-vous à Kinshasa ?',
      answer: 'Oui, via notre réseau Afrique centrale, sur devis.',
      order: 1,
    });

    const list = await faq.list();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.id);
    expect(list[0].category).toBe('general');
  });

  it('masque une question retirée sans la supprimer', async () => {
    const store = createFakeFirestore();
    const faq = new FaqService(asFirestoreService(store) as never);
    const created = await faq.create({
      question: 'Question à retirer ?',
      answer: 'Réponse conservée pour un rétablissement ultérieur.',
    });

    await faq.update(created.id, { isActive: false });

    expect(await faq.list()).toHaveLength(0);
    const all = await faq.listAll();
    expect(all).toHaveLength(1);
    expect(all[0].isActive).toBe(false);
  });

  it('trie les questions par ordre choisi, pas par date de saisie', async () => {
    const faq = new FaqService(asFirestoreService(createFakeFirestore()) as never);
    await faq.create({ question: 'Deuxième ?', answer: 'Réponse deux.', order: 2 });
    await faq.create({ question: 'Première ?', answer: 'Réponse une.', order: 1 });

    const list = await faq.list();
    expect(list.map((entry) => entry.order)).toEqual([1, 2]);
  });
});
