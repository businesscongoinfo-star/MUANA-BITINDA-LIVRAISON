import { Injectable, Logger } from '@nestjs/common';
import type { Path, Point } from './moto.types.js';

const TIMEOUT_MS = 4_500;
/** Détour moyen d'une ville par rapport à la ligne droite. */
const DETOUR = 1.35;
/** Allure moyenne d'une moto en ville, arrêts compris. */
const KM_PER_HOUR = 24;
const MAX_POINTS = 160;
const CACHE = 400;

const rad = (value: number) => (value * Math.PI) / 180;

/** Distance à vol d'oiseau, en kilomètres. */
export function straightKm(a: Point, b: Point): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const pathKm = (path: Path): number =>
  path.slice(1).reduce((sum, [lat, lng], index) => sum + straightKm({ lat: path[index][0], lng: path[index][1] }, { lat, lng }), 0);

/** Garde au plus `MAX_POINTS` points, extrémités comprises. */
export function thin(path: Path, max = MAX_POINTS): Path {
  if (path.length <= max) return path;
  const step = (path.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => path[Math.round(index * step)]);
}

export type Route = { km: number; minutes: number; path: Path; source: 'ROAD' | 'ESTIMATE' };
export type Place = Point & { label: string; detail: string };

type Feature = {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | undefined>;
};

/**
 * Adresses et trajets, d'après OpenStreetMap.
 *
 * Les services publics sont interrogés par l'API, jamais par le navigateur :
 * rien ne transmet l'identité du client, et un cache évite de redemander le
 * même trajet. S'ils se taisent, la distance est estimée — une course reste
 * toujours chiffrable. `MOTO_ROUTING_URL` et `MOTO_GEOCODER_URL` permettent de
 * passer à un serveur dédié sans toucher au code.
 */
@Injectable()
export class MapService {
  private readonly logger = new Logger('MapService');
  private readonly cache = new Map<string, unknown>();

  private get router() {
    return (process.env.MOTO_ROUTING_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
  }
  private get geocoder() {
    return (process.env.MOTO_GEOCODER_URL || 'https://photon.komoot.io').replace(/\/+$/, '');
  }

  async route(from: Point, to: Point): Promise<Route> {
    const at = (point: Point) => `${point.lng.toFixed(5)},${point.lat.toFixed(5)}`;
    const answer = await this.read<{
      routes?: { distance: number; duration: number; geometry?: { coordinates?: [number, number][] } }[];
    }>(`${this.router}/route/v1/driving/${at(from)};${at(to)}?overview=full&geometries=geojson`);
    const found = answer?.routes?.[0];
    const line = found?.geometry?.coordinates ?? [];
    if (!found || line.length < 2) return this.estimate(from, to);
    return {
      km: Math.round(found.distance / 100) / 10,
      minutes: Math.max(1, Math.round(found.duration / 60)),
      path: thin(line.map(([lng, lat]) => [lat, lng])),
      source: 'ROAD',
    };
  }

  /** Trajet sans service routier : ligne droite majorée. */
  estimate(from: Point, to: Point): Route {
    const km = Math.round(straightKm(from, to) * DETOUR * 10) / 10;
    return {
      km,
      minutes: Math.max(1, Math.round((km / KM_PER_HOUR) * 60)),
      path: [[from.lat, from.lng], [to.lat, to.lng]],
      source: 'ESTIMATE',
    };
  }

  /** Adresses proches d'une ville. `null` : le service n'a pas répondu. */
  async search(text: string, near: Point, radiusKm: number, locale: string, country?: string | null): Promise<Place[] | null> {
    const params = new URLSearchParams({ q: text, lat: String(near.lat), lon: String(near.lng), limit: '8' });
    if (locale === 'fr' || locale === 'en') params.set('lang', locale);
    const answer = await this.read<{ features?: Feature[] }>(`${this.geocoder}/api/?${params}`);
    if (!answer) return null;
    const places = (answer.features ?? [])
      .filter(({ properties }) => !country || !properties?.countrycode || properties.countrycode === country)
      .flatMap((feature) => this.place(feature) ?? []);
    const seen = new Set<string>();
    return places
      .filter((place) => straightKm(place, near) <= radiusKm)
      .filter((place) => {
        const key = `${place.label}|${place.detail}`;
        return !seen.has(key) && Boolean(seen.add(key));
      })
      .slice(0, 6);
  }

  /** Nom du lieu sous une épingle posée à la main. */
  async nameOf(point: Point, locale: string): Promise<Place | null> {
    const params = new URLSearchParams({ lat: point.lat.toFixed(5), lon: point.lng.toFixed(5) });
    if (locale === 'fr' || locale === 'en') params.set('lang', locale);
    const answer = await this.read<{ features?: Feature[] }>(`${this.geocoder}/reverse?${params}`);
    const place = answer?.features?.[0] && this.place(answer.features[0]);
    return place ? { ...place, ...point } : null;
  }

  private place(feature: Feature): Place | null {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const info = feature.properties ?? {};
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    const street = [info.housenumber, info.street].filter(Boolean).join(' ');
    const label = info.name || street || info.district || info.city;
    if (!label) return null;
    const detail = [street, info.district, info.city ?? info.county]
      .filter((part, index, all) => part && part !== label && all.indexOf(part) === index)
      .join(', ');
    return { lat, lng, label, detail };
  }

  private async read<T>(url: string): Promise<T | null> {
    const known = this.cache.get(url);
    if (known) return known as T;
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'moto-delivery-api/1.0' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as T;
      if (this.cache.size >= CACHE) this.cache.delete(this.cache.keys().next().value as string);
      this.cache.set(url, body);
      return body;
    } catch (error) {
      // Sans l'adresse demandée : ce serait celle d'un client.
      this.logger.warn(`Carte injoignable (${new URL(url).host}) : ${error instanceof Error ? error.message : 'erreur'}`);
      return null;
    }
  }
}
