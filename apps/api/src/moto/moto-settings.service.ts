import { BadRequestException, Injectable } from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { newId } from '../firebase/firestore.utils.js';
import { straightKm } from './map.service.js';
import type { MotoSettingsDto, ZoneDto } from './moto.dto.js';
import type { MotoSettings, Point, Zone } from './moto.types.js';
import { hasRates } from './pricing.js';

/** Pays du service donnés par la direction ; elle en ajoute et en retire depuis « Pays et responsables ». */
const COUNTRIES = ['CG', 'CD', 'AO', 'CM', 'GA'];

const DEFAULTS: MotoSettings = {
  riderPercent: 70,
  zones: [],
  countries: COUNTRIES.map((code) => ({ code, phone: null, whatsapp: null })),
  notifyEmails: [],
  notifyPhones: [],
  requireCode: false,
  smsCustomers: true,
  instantPayouts: true,
  instantLimit: 200_000,
};

/**
 * Réglages de la livraison locale, saisis par la direction.
 *
 * Aucun prix n'est fourni d'office : tant qu'une ville n'a pas de grille, le
 * site ne propose pas de course, plutôt que d'annoncer un tarif inventé.
 */
@Injectable()
export class MotoSettingsService {
  private cached: { value: MotoSettings; at: number } | null = null;

  constructor(private readonly firestore: FirestoreService) {}

  async read(): Promise<MotoSettings> {
    if (this.cached && Date.now() - this.cached.at < 30_000) return this.cached.value;
    const saved = await this.store.get('moto');
    const value = { ...DEFAULTS, ...saved };
    this.cached = { value, at: Date.now() };
    return value;
  }

  async update(dto: MotoSettingsDto): Promise<MotoSettings> {
    const current = await this.read();
    const next: MotoSettings = {
      riderPercent: dto.riderPercent ?? current.riderPercent,
      notifyEmails: dto.notifyEmails?.map((item) => item.trim().toLowerCase()).filter(Boolean) ?? current.notifyEmails,
      notifyPhones: dto.notifyPhones?.map((item) => item.trim()).filter(Boolean) ?? current.notifyPhones,
      requireCode: dto.requireCode ?? current.requireCode,
      smsCustomers: dto.smsCustomers ?? current.smsCustomers,
      instantPayouts: dto.instantPayouts ?? current.instantPayouts,
      instantLimit: dto.instantLimit ?? current.instantLimit,
      zones: current.zones,
      countries: dto.countries
        ? [...new Map(dto.countries.map(({ code, phone, whatsapp }) => [code, { code, phone: phone?.trim() || null, whatsapp: whatsapp?.trim() || null }])).values()]
        : current.countries,
    };
    return this.save(next);
  }

  /** Crée ou remplace la grille d'une ville. */
  async saveZone(id: string | null, dto: ZoneDto): Promise<MotoSettings> {
    const current = await this.read();
    if (id && !current.zones.some((zone) => zone.id === id)) {
      throw new BadRequestException('Cette ville n’existe plus. Rechargez la page.');
    }
    const tiers = dto.tiers
      .map(({ upToKm, price }) => ({ upToKm, price }))
      .sort((a, b) => a.upToKm - b.upToKm);
    if (new Set(tiers.map((tier) => tier.upToKm)).size !== tiers.length) {
      throw new BadRequestException('Deux paliers portent la même distance.');
    }
    const zone: Zone = {
      id: id ?? newId(),
      name: dto.name.trim(),
      country: dto.country,
      currency: dto.currency,
      active: dto.active,
      depot: { address: dto.depotAddress.trim(), lat: dto.depotLat, lng: dto.depotLng },
      radiusKm: dto.radiusKm,
      tiers,
      extraPerKm: dto.extraPerKm,
      sizeFees: { MEDIUM: dto.mediumFee, LARGE: dto.largeFee },
      expressFee: dto.expressFee,
      nightPercent: dto.nightPercent,
      nightFrom: dto.nightFrom,
      nightTo: dto.nightTo,
      roundTo: dto.roundTo,
    };
    return this.save({
      ...current,
      zones: id ? current.zones.map((item) => (item.id === id ? zone : item)) : [...current.zones, zone],
    });
  }

  async removeZone(id: string): Promise<MotoSettings> {
    const current = await this.read();
    return this.save({ ...current, zones: current.zones.filter((zone) => zone.id !== id) });
  }

  /** Villes ouvertes au public, sans les réglages internes. */
  async openZones() {
    const { zones } = await this.read();
    return zones.filter(hasRates).map(({ id, name, country, currency, depot, radiusKm, tiers, extraPerKm, sizeFees, expressFee, nightPercent, nightFrom, nightTo }) => ({
      id, name, country: country ?? null, currency, center: { lat: depot.lat, lng: depot.lng }, radiusKm, tiers, extraPerKm, sizeFees, expressFee, nightPercent, nightFrom, nightTo,
    }));
  }

  /** Pays du service, pour le site : où l'on commande en ligne, et où l'on appelle. */
  async coverage() {
    const { zones, countries } = await this.read();
    const open = zones.filter(hasRates);
    const codes = new Set([...countries.map((item) => item.code), ...open.flatMap((zone) => zone.country ?? [])]);
    return [...codes].map((code) => {
      const declared = countries.find((item) => item.code === code);
      return {
        code,
        phone: declared?.phone ?? null,
        whatsapp: declared?.whatsapp ?? null,
        cities: open
          .filter((zone) => zone.country === code)
          .map(({ id, name, currency, tiers }) => ({ id, name, currency, from: Math.min(...tiers.map((tier) => tier.price)) })),
      };
    });
  }

  /** Ville qui dessert ce point : la plus proche dont le rayon le couvre. */
  async zoneAt(point: Point): Promise<Zone | null> {
    const { zones } = await this.read();
    return (
      zones
        .filter(hasRates)
        .map((zone) => ({ zone, km: straightKm(zone.depot, point) }))
        .filter(({ zone, km }) => km <= zone.radiusKm)
        .sort((a, b) => a.km - b.km)[0]?.zone ?? null
    );
  }

  async zone(id: string | null | undefined): Promise<Zone | null> {
    return (await this.read()).zones.find((zone) => zone.id === id) ?? null;
  }

  private async save(next: MotoSettings): Promise<MotoSettings> {
    // Sans fusion : une ville retirée doit disparaître du document.
    await this.store.put('moto', { ...next, id: 'moto', updatedAt: new Date() }, { merge: false });
    this.cached = null;
    return this.read();
  }

  private get store() {
    return documentStore<MotoSettings & { id: string }>('meta', Boolean(this.firestore.ready), () => this.firestore.client);
  }
}
