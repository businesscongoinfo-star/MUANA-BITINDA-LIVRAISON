import { Injectable } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { readAll } from '../firebase/firestore.utils.js';
import { demoDb } from '../common/demo-store.js';
import { SiteType } from '../common/enums.js';
import { countryLabel } from './country-names.js';

/**
 * Destinations publiées sur la vitrine.
 *
 * Les destinations ne sont plus une constante du code : elles viennent du
 * **réseau administrable** (pays → villes → sites). Le Super Admin ouvre une
 * ville dans le tableau de bord, elle apparaît sur le site.
 *
 * Trois précautions :
 *  - seuls les pays **actifs**, les villes **actives** et les sites **actifs**
 *    sont publiés : on ne présente jamais un couloir qu'on n'exploite pas ;
 *  - aucune coordonnée interne (responsable, notes, volumes, tarifs) ne sort :
 *    la projection ne contient que nom, code pays et type de site ;
 *  - si le réseau est vide (installation neuve), la réponse est une liste
 *    vide — le site garde alors sa liste de référence, jamais une page vide.
 */
@Injectable()
export class DestinationsService {
  constructor(private readonly firestore: FirestoreService) {}

  async publication() {
    const network = await this.readNetwork();
    if (network.countries.length === 0) {
      return { source: 'vide' as const, countries: [] };
    }
    return { source: 'network' as const, countries: network.countries };
  }

  /** Coordonnées publiques des bureaux, par pays (section « Nos agences »). */
  async offices() {
    const { sites, countries } = await this.readNetwork();
    const byCode = new Map(countries.map((country) => [country.code, country]));

    return {
      data: sites.map((site) => {
        const country = byCode.get(site.country);
        return {
          id: site.id,
          code: site.code,
          name: site.name,
          type: site.type,
          country: site.country,
          countryName: country?.name ?? site.country,
          flag: country?.flag ?? '🌍',
          city: site.city,
          address: site.address,
          phone: site.phone,
          email: site.email,
          hours: site.hours,
        };
      }),
    };
  }

  private async readNetwork() {
    type CountryDoc = {
      code?: string;
      name?: string;
      dialCode?: string | null;
      isActive?: boolean;
    };
    type CityDoc = { country?: string; name?: string; region?: string | null; isActive?: boolean };
    type SiteDoc = {
      code?: string;
      name?: string;
      type?: string;
      country?: string;
      city?: string;
      address?: string | null;
      phone?: string | null;
      email?: string | null;
      hours?: string | null;
      isActive?: boolean;
    };

    let countryDocs: CountryDoc[];
    let cityDocs: CityDoc[];
    let siteDocs: SiteDoc[];

    // `FirestoreService.ready` est la seule source de vérité : quand la base
    // n'est pas configurée, l'API tourne en démonstration et lit son magasin
    // en mémoire. Se fier à la variable d'environnement seule laisserait
    // passer des lectures Firestore sur une base absente.
    if (!this.firestore.ready) {
      const db = demoDb();
      countryDocs = db.countries as unknown as CountryDoc[];
      cityDocs = db.cities as unknown as CityDoc[];
      siteDocs = db.agencies as unknown as SiteDoc[];
    } else {
      const [countries, cities, sites] = await Promise.all([
        readAll<CountryDoc>(this.firestore.client, COLLECTIONS.countries),
        readAll<CityDoc>(this.firestore.client, COLLECTIONS.cities),
        readAll<SiteDoc>(this.firestore.client, COLLECTIONS.agencies),
      ]);
      countryDocs = countries;
      cityDocs = cities;
      siteDocs = sites;
    }

    const activeSites = siteDocs.filter(
      (site) => site.isActive !== false && Boolean(site.country) && Boolean(site.city),
    );

    /*
     * Les pays publiés sont ceux qui ont **un site actif**, plus ceux du
     * référentiel. Avant, seul le référentiel comptait : une agence ouverte en
     * RDC ou au Nigeria — les deux n'y figurent pas en production — disparaissait
     * de la page Destinations alors que ses bureaux étaient publiés.
     */
    const known = new Map<string, CountryDoc>(
      countryDocs
        .filter((country) => Boolean(country.code))
        .map((country) => [String(country.code).toUpperCase(), country]),
    );
    for (const site of activeSites) {
      const code = String(site.country ?? '').toUpperCase();
      if (code && !known.has(code)) known.set(code, { code });
    }

    // Villes des sites actifs absentes du référentiel : elles doivent apparaître.
    for (const site of activeSites) {
      const code = String(site.country ?? '').toUpperCase();
      const name = String(site.city ?? '');
      if (!code || !name) continue;
      if (
        cityDocs.some(
          (city) =>
            String(city.country ?? '').toUpperCase() === code &&
            String(city.name ?? '').toLowerCase() === name.toLowerCase(),
        )
      ) {
        continue;
      }
      cityDocs.push({ country: code, name, isActive: true });
    }

    const countries = [...known.values()]
      .filter(
        (country) =>
          Boolean(country.code) &&
          // Un pays désactivé volontairement reste masqué ; un pays absent du
          // référentiel (donc sans `isActive`) est publié s'il a un site.
          (country.isActive !== false || !countryDocs.includes(country)),
      )
      .map((country) => {
        const code = String(country.code).toUpperCase();
        const cities = cityDocs
          .filter(
            (city) =>
              city.isActive !== false &&
              String(city.country ?? '').toUpperCase() === code &&
              Boolean(city.name),
          )
          .map((city) => {
            const name = String(city.name);
            const sites = activeSites.filter(
              (site) =>
                String(site.country ?? '').toUpperCase() === code &&
                String(site.city ?? '').toLowerCase() === name.toLowerCase(),
            );
            return {
              name,
              region: city.region ?? null,
              sites: sites.map((site) => ({
                code: site.code ?? '',
                name: site.name ?? '',
                type: normalizeType(site.type),
              })),
              /** Une ville est « desservie » dès qu'un site y est ouvert. */
              served: sites.length > 0,
              /** Un entrepôt ou un hub de transit ouvre le stockage/groupage. */
              warehouse: sites.some(
                (site) =>
                  normalizeType(site.type) === SiteType.WAREHOUSE ||
                  normalizeType(site.type) === SiteType.TRANSIT_HUB,
              ),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));

        return {
          code,
          // Le nom vient du référentiel, sinon d'une table ISO : sans elle,
          // l'API renvoyait « CG » et le visiteur lisait « CG » sous le
          // sélecteur de pays.
          name: String(country.name ?? countryLabel(code)),
          dialCode: country.dialCode ?? null,
          flag: flagOf(code),
          cities,
          served: cities.some((city) => city.served),
        };
      })
      // Un pays sans ville ouverte n'est pas une destination : l'afficher
      // laisserait croire à un couloir qui n'existe pas.
      .filter((country) => country.cities.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));

    const sites = activeSites
      .map((site) => ({
        id: String((site as { id?: string }).id ?? ''),
        code: site.code ?? '',
        name: site.name ?? '',
        type: normalizeType(site.type),
        country: String(site.country ?? '').toUpperCase(),
        city: String(site.city ?? ''),
        address: site.address ?? null,
        phone: site.phone ?? null,
        email: site.email ?? null,
        hours: site.hours ?? null,
      }))
      .sort((a, b) => a.country.localeCompare(b.country) || a.city.localeCompare(b.city));

    return { countries, sites };
  }
}

/** Type de site normalisé : une agence sans type explicite reste une agence. */
function normalizeType(value: unknown): string {
  const known = Object.values(SiteType) as string[];
  return typeof value === 'string' && known.includes(value) ? value : SiteType.AGENCY;
}

/**
 * Drapeau du pays à partir du code ISO 3166-1 alpha-2.
 *
 * Aucune table à maintenir : les indicateurs régionaux Unicode se calculent à
 * partir des deux lettres.
 */
export function flagOf(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '🌍';
  return String.fromCodePoint(
    ...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65),
  );
}

