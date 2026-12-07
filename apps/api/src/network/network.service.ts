import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import { newId, patchOne, readAll, readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import {
  demoDb,
  newId as demoNewId,
  type DemoCity,
  type DemoCountry,
  type DemoZone,
} from '../common/demo-store.js';
import { SiteType } from '../common/enums.js';
import {
  CreateCityDto,
  CreateCountryDto,
  CreateSiteDto,
  CreateZoneDto,
  ListNetworkQueryDto,
  UpdateCityDto,
  UpdateCountryDto,
  UpdateSiteDto,
  UpdateZoneDto,
} from './network.dto.js';

type CountryDoc = {
  code: string;
  name: string;
  dialCode: string | null;
  currency: string | null;
  isActive: boolean;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

type CityDoc = {
  country: string;
  name: string;
  region: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

type ZoneDoc = {
  name: string;
  country: string;
  city: string | null;
  agencyId: string | null;
  surcharge: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

/**
 * Champs ajoutés à une agence existante pour en faire un site du réseau.
 *
 * Rien n'est obligatoire : les agences créées avant ce module (BZV, PNR…)
 * restent valides et sont lues comme des `AGENCY` sans coordonnées.
 */
type SiteExtras = {
  type?: string;
  region?: string | null;
  email?: string | null;
  managerId?: string | null;
  parentId?: string | null;
};

type AgencyWithExtras = {
  id: string;
  code: string;
  name: string;
  country: string;
  city: string;
  address?: string | null;
  phone?: string | null;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  counts?: { shipments: number };
  managers?: { id: string; fullName: string; email: string }[];
} & SiteExtras;

/**
 * Réseau international : pays, villes, sites (siège, bureaux, agences,
 * entrepôts, points de collecte, centres de transit) et zones de livraison.
 *
 * Tout est administrable depuis le tableau de bord : ouvrir un pays ou un
 * bureau ne demande ni redéploiement ni intervention d'un développeur.
 *
 * Les **sites** s'appuient sur la collection `agencies` existante (les colis,
 * l'équipe et le site public y font référence) : un site de type AGENCY est une
 * agence, un entrepôt est une agence de type WAREHOUSE. C'est ce qui évite une
 * migration de données et une seconde source de vérité.
 */
@Injectable()
export class NetworkService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  // -------------------------------------------------------------------------
  // Pays
  // -------------------------------------------------------------------------

  async listCountries() {
    const items = isDemoMode()
      ? demoDb().countries.map((country) => ({ ...country }))
      : await readAll<CountryDoc>(this.db, COLLECTIONS.countries);

    return items.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createCountry(dto: CreateCountryDto) {
    const code = dto.code.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw new BadRequestException('Le code pays doit compter 2 lettres (ISO 3166-1).');
    }

    if (isDemoMode()) {
      if (demoDb().countries.some((country) => country.code === code)) {
        throw new ConflictException(`Le pays ${code} existe déjà.`);
      }
      const now = new Date();
      const country: DemoCountry = {
        id: demoNewId(),
        code,
        name: dto.name.trim(),
        dialCode: dto.dialCode ?? null,
        currency: dto.currency?.toUpperCase() ?? null,
        isActive: dto.isActive ?? true,
        notes: dto.notes ?? null,
        createdAt: now,
        updatedAt: now,
      };
      demoDb().countries.push(country);
      return country;
    }

    const existing = await readAll<CountryDoc>(this.db, COLLECTIONS.countries);
    if (existing.some((country) => country.code === code)) {
      throw new ConflictException(`Le pays ${code} existe déjà.`);
    }

    const now = new Date();
    const record: CountryDoc = {
      code,
      name: dto.name.trim(),
      dialCode: dto.dialCode ?? null,
      currency: dto.currency?.toUpperCase() ?? null,
      isActive: dto.isActive ?? true,
      notes: dto.notes ?? null,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${code} ${dto.name}`),
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.countries)
      .doc(id)
      .set({ ...toPlain(record), id });
    return { id, ...record };
  }

  async updateCountry(id: string, dto: UpdateCountryDto) {
    if (isDemoMode()) {
      const country = demoDb().countries.find((item) => item.id === id);
      if (!country) throw new NotFoundException(`Pays ${id} introuvable.`);
      Object.assign(country, {
        ...dto,
        ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
        updatedAt: new Date(),
      });
      return country;
    }

    const existing = await readOne<CountryDoc>(this.db, COLLECTIONS.countries, id);
    if (!existing) throw new NotFoundException(`Pays ${id} introuvable.`);

    await patchOne(this.db, COLLECTIONS.countries, id, {
      ...dto,
      ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
      ...(dto.name ? { searchKey: searchKey(`${existing.code} ${dto.name}`) } : {}),
      updatedAt: new Date(),
    });
    return readOne<CountryDoc>(this.db, COLLECTIONS.countries, id);
  }

  // -------------------------------------------------------------------------
  // Villes
  // -------------------------------------------------------------------------

  async listCities(query: ListNetworkQueryDto = {}) {
    const items = isDemoMode()
      ? demoDb().cities.map((city) => ({ ...city }))
      : await readAll<CityDoc>(this.db, COLLECTIONS.cities);

    const code = query.country?.toUpperCase();
    return items
      .filter((city) => !code || city.country.toUpperCase() === code)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createCity(dto: CreateCityDto) {
    const country = dto.country.trim().toUpperCase();
    await this.assertCountry(country);

    if (isDemoMode()) {
      const db = demoDb();
      if (
        db.cities.some(
          (city) =>
            city.country === country &&
            city.name.toLowerCase() === dto.name.trim().toLowerCase(),
        )
      ) {
        throw new ConflictException(`La ville ${dto.name} existe déjà dans ce pays.`);
      }
      const now = new Date();
      const city: DemoCity = {
        id: demoNewId(),
        country,
        name: dto.name.trim(),
        region: dto.region ?? null,
        isActive: dto.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      db.cities.push(city);
      return city;
    }

    const now = new Date();
    const record: CityDoc = {
      country,
      name: dto.name.trim(),
      region: dto.region ?? null,
      isActive: dto.isActive ?? true,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${dto.name} ${dto.region ?? ''} ${country}`),
    };
    const id = newId();
    await this.db
      .collection(COLLECTIONS.cities)
      .doc(id)
      .set({ ...toPlain(record), id });
    return { id, ...record };
  }

  async updateCity(id: string, dto: UpdateCityDto) {
    if (isDemoMode()) {
      const city = demoDb().cities.find((item) => item.id === id);
      if (!city) throw new NotFoundException(`Ville ${id} introuvable.`);
      Object.assign(city, { ...dto, updatedAt: new Date() });
      return city;
    }

    const existing = await readOne<CityDoc>(this.db, COLLECTIONS.cities, id);
    if (!existing) throw new NotFoundException(`Ville ${id} introuvable.`);

    await patchOne(this.db, COLLECTIONS.cities, id, {
      ...dto,
      updatedAt: new Date(),
    });
    return readOne<CityDoc>(this.db, COLLECTIONS.cities, id);
  }

  // -------------------------------------------------------------------------
  // Sites (agences, bureaux, entrepôts…)
  // -------------------------------------------------------------------------

  /** Liste du réseau, avec le type de chaque site et son responsable. */
  async listSites(query: ListNetworkQueryDto = {}) {
    const { agencies, users } = isDemoMode()
      ? {
          agencies: demoDb().agencies as unknown as AgencyWithExtras[],
          users: demoDb().users,
        }
      : {
          agencies: await readAll<AgencyWithExtras>(this.db, COLLECTIONS.agencies),
          users: await readAll<{
            id: string;
            fullName?: string;
            email?: string;
            role?: string;
            agencyId?: string | null;
          }>(this.db, COLLECTIONS.users),
        };

    const managerByAgency = new Map<string, { id: string; fullName: string; email: string }[]>();
    for (const user of users) {
      if (!user.agencyId) continue;
      if (user.role !== 'MANAGER' && user.role !== 'COUNTRY_ADMIN' && user.role !== 'ADMIN') {
        continue;
      }
      const list = managerByAgency.get(user.agencyId) ?? [];
      list.push({
        id: user.id,
        fullName: (user.fullName ?? '').trim() || 'Membre sans nom',
        email: (user.email ?? '').trim(),
      });
      managerByAgency.set(user.agencyId, list);
    }

    const country = query.country?.toUpperCase();
    const city = query.city?.toLowerCase();
    const needle = (query.search ?? '').trim().toLowerCase();

    const items = agencies
      .map((agency) => ({
        ...agency,
        // Une agence sans type explicite reste une agence.
        type: (agency.type as string) ?? SiteType.AGENCY,
        managers: managerByAgency.get(agency.id) ?? [],
      }))
      .filter((site) => !country || site.country.toUpperCase() === country)
      .filter((site) => !city || site.city.toLowerCase() === city)
      .filter((site) => !query.type || site.type === query.type)
      .filter(
        (site) =>
          !needle ||
          `${site.code} ${site.name} ${site.city} ${site.country}`
            .toLowerCase()
            .includes(needle),
      )
      .sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));

    return items;
  }

  async createSite(dto: CreateSiteDto) {
    const code = dto.code.trim().toUpperCase();
    const country = dto.country.trim().toUpperCase();
    await this.assertCountry(country);

    const exists = isDemoMode()
      ? demoDb().agencies.some((agency) => agency.code.toUpperCase() === code)
      : (await readAll<{ code?: string }>(this.db, COLLECTIONS.agencies)).some(
          (agency) => (agency.code ?? '').toUpperCase() === code,
        );

    if (exists) throw new ConflictException(`Le code site « ${code} » est déjà utilisé.`);

    if (isDemoMode()) {
      const now = new Date();
      const agency = {
        id: demoNewId(),
        code,
        name: dto.name.trim(),
        country,
        city: dto.city.trim(),
        address: dto.address ?? null,
        phone: dto.phone ?? null,
        isActive: dto.isActive ?? true,
        createdAt: now,
        updatedAt: now,
        type: dto.type,
        region: dto.region ?? null,
        email: dto.email ?? null,
        managerId: dto.managerId ?? null,
        parentId: dto.parentId ?? null,
      };
      demoDb().agencies.push(agency as never);
      await this.upsertCity(country, dto.city, dto.region);
      return agency;
    }

    const now = new Date();
    const record = {
      code,
      name: dto.name.trim(),
      country,
      city: dto.city.trim(),
      address: dto.address ?? null,
      phone: dto.phone ?? null,
      isActive: dto.isActive ?? true,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${code} ${dto.name} ${dto.city}`),
      type: dto.type,
      region: dto.region ?? null,
      email: dto.email ?? null,
      managerId: dto.managerId ?? null,
      parentId: dto.parentId ?? null,
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.agencies)
      .doc(id)
      .set({ ...toPlain(record), id });
    await this.upsertCity(country, dto.city, dto.region);

    return { id, ...record };
  }

  async updateSite(id: string, dto: UpdateSiteDto) {
    if (isDemoMode()) {
      const agency = demoDb().agencies.find((item) => item.id === id);
      if (!agency) throw new NotFoundException(`Site ${id} introuvable.`);
      Object.assign(agency, {
        ...dto,
        ...(dto.country ? { country: dto.country.toUpperCase() } : {}),
        ...(dto.code ? { code: dto.code.toUpperCase() } : {}),
        updatedAt: new Date(),
      });
      return agency;
    }

    const existing = await readOne<AgencyWithExtras>(
      this.db,
      COLLECTIONS.agencies,
      id,
    );
    if (!existing) throw new NotFoundException(`Site ${id} introuvable.`);

    if (dto.code) {
      const code = dto.code.toUpperCase();
      const all = await readAll<{ id: string; code?: string }>(
        this.db,
        COLLECTIONS.agencies,
      );
      if (
        all.some(
          (agency) => (agency.code ?? '').toUpperCase() === code && agency.id !== id,
        )
      ) {
        throw new ConflictException(`Le code site « ${dto.code} » est déjà utilisé.`);
      }
    }

    await patchOne(this.db, COLLECTIONS.agencies, id, {
      ...dto,
      ...(dto.country ? { country: dto.country.toUpperCase() } : {}),
      ...(dto.code ? { code: dto.code.toUpperCase() } : {}),
      updatedAt: new Date(),
    });

    if (dto.city || dto.country) {
      await this.upsertCity(
        (dto.country ?? existing.country).toUpperCase(),
        dto.city ?? existing.city,
        dto.region ?? existing.region ?? undefined,
      );
    }

    return readOne<AgencyWithExtras>(this.db, COLLECTIONS.agencies, id);
  }

  // -------------------------------------------------------------------------
  // Zones de livraison
  // -------------------------------------------------------------------------

  async listZones(query: ListNetworkQueryDto = {}) {
    const items = isDemoMode()
      ? demoDb().zones.map((zone) => ({ ...zone }))
      : await readAll<ZoneDoc>(this.db, COLLECTIONS.zones);

    const code = query.country?.toUpperCase();
    const city = query.city?.toLowerCase();
    return items
      .filter((zone) => !code || zone.country.toUpperCase() === code)
      .filter((zone) => !city || (zone.city ?? '').toLowerCase() === city)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createZone(dto: CreateZoneDto) {
    const country = dto.country.trim().toUpperCase();
    await this.assertCountry(country);

    if (dto.agencyId) await this.assertAgency(dto.agencyId);

    if (isDemoMode()) {
      const now = new Date();
      const zone: DemoZone = {
        id: demoNewId(),
        name: dto.name.trim(),
        country,
        city: dto.city ?? null,
        agencyId: dto.agencyId ?? null,
        surcharge: dto.surcharge ?? 0,
        isActive: dto.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      demoDb().zones.push(zone);
      return zone;
    }

    const now = new Date();
    const record: ZoneDoc = {
      name: dto.name.trim(),
      country,
      city: dto.city ?? null,
      agencyId: dto.agencyId ?? null,
      surcharge: dto.surcharge ?? 0,
      isActive: dto.isActive ?? true,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${dto.name} ${dto.city ?? ''} ${country}`),
    };
    const id = newId();
    await this.db
      .collection(COLLECTIONS.zones)
      .doc(id)
      .set({ ...toPlain(record), id });
    return { id, ...record };
  }

  async updateZone(id: string, dto: UpdateZoneDto) {
    if (dto.agencyId) await this.assertAgency(dto.agencyId);

    if (isDemoMode()) {
      const zone = demoDb().zones.find((item) => item.id === id);
      if (!zone) throw new NotFoundException(`Zone ${id} introuvable.`);
      Object.assign(zone, { ...dto, updatedAt: new Date() });
      return zone;
    }

    const existing = await readOne<ZoneDoc>(this.db, COLLECTIONS.zones, id);
    if (!existing) throw new NotFoundException(`Zone ${id} introuvable.`);

    await patchOne(this.db, COLLECTIONS.zones, id, {
      ...dto,
      updatedAt: new Date(),
    });
    return readOne<ZoneDoc>(this.db, COLLECTIONS.zones, id);
  }

  // -------------------------------------------------------------------------
  // Synthèse (utilisée par le tableau de bord)
  // -------------------------------------------------------------------------

  /**
   * Photo du réseau : combien de pays ouverts, de villes, de sites par type et
   * de zones. Calculée à la demande, sans agrégat à maintenir.
   */
  async overview() {
    const [countries, cities, sites, zones] = await Promise.all([
      this.listCountries(),
      this.listCities(),
      this.listSites(),
      this.listZones(),
    ]);

    const byType: Record<string, number> = {};
    for (const site of sites) {
      const type = (site.type as string) ?? SiteType.AGENCY;
      byType[type] = (byType[type] ?? 0) + 1;
    }

    return {
      countries: {
        total: countries.length,
        active: countries.filter((country) => country.isActive).length,
      },
      cities: cities.length,
      sites: { total: sites.length, byType },
      zones: zones.length,
      agenciesWithoutManager: sites.filter(
        (site) => (site.type ?? SiteType.AGENCY) === SiteType.AGENCY && !site.managers?.length,
      ).length,
    };
  }

  // -------------------------------------------------------------------------
  // Utilitaires
  // -------------------------------------------------------------------------

  /** Ajoute la ville du site au référentiel si elle n'y est pas encore. */
  private async upsertCity(country: string, city: string, region?: string) {
    const name = city.trim();
    if (!name) return;

    const existing = await this.listCities({ country });
    if (existing.some((item) => item.name.toLowerCase() === name.toLowerCase())) return;

    try {
      await this.createCity({ country, name, region } as CreateCityDto);
    } catch {
      // Une ville déjà créée entre-temps (ou un pays non référencé) ne doit pas
      // faire échouer la création du site.
    }
  }

  private async assertCountry(code: string) {
    const countries = await this.listCountries();
    if (!countries.some((country) => country.code.toUpperCase() === code)) {
      throw new BadRequestException(
        `Le pays ${code} n'est pas encore ouvert dans le réseau : ajoutez-le d'abord.`,
      );
    }
  }

  private async assertAgency(id: string) {
    const found = isDemoMode()
      ? demoDb().agencies.some((agency) => agency.id === id)
      : Boolean(await readOne(this.db, COLLECTIONS.agencies, id));
    if (!found) throw new NotFoundException(`Site ${id} introuvable.`);
  }
}
