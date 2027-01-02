import { Injectable } from '@nestjs/common';
import { MapService, pathKm, straightKm, thin } from './map.service.js';
import { MotoStore } from './moto.store.js';
import type { Path, Point, Ride, Rider } from './moto.types.js';

type Fix = Point & { at: Date };
type Live = Fix & { km: number; minutes: number; path: Path };
type Plan = { from: Point; km: number; minutes: number; path: Path; at: number; target: string };

/** Une position plus ancienne n'est plus « en direct ». */
const FRESH_MS = 3 * 60_000;
const SAVE_EVERY_MS = 60_000;
const REPLAN_KM = 0.25;
const REPLAN_MS = 90_000;
const RIDES_MS = 45_000;

/**
 * Position des motards, en direct.
 *
 * Un téléphone envoie sa position toutes les quinze secondes. L'écrire à chaque
 * fois en base épuiserait le quota pour une information périmée aussitôt : elle
 * vit en mémoire, et une copie par minute suffit à survivre à un redémarrage.
 */
@Injectable()
export class MotoLiveService {
  private readonly fixes = new Map<string, Fix>();
  private readonly saved = new Map<string, number>();
  private readonly plans = new Map<string, Plan>();
  private readonly trails = new Map<string, Path>();
  private readonly rides = new Map<string, { at: number; list: Ride[] }>();
  /** Lecture en route : une course modifiée entre-temps la rend caduque. */
  private readonly reading = new Map<string, symbol>();

  constructor(
    private readonly store: MotoStore,
    private readonly map: MapService,
  ) {}

  /** Nouvelle position d'un motard ; rend les trajets de ses courses en main. */
  async report(rider: Rider, point: Point): Promise<void> {
    const now = new Date();
    this.fixes.set(rider.id, { ...point, at: now });
    for (const ride of await this.inHand(rider.id)) {
      if (ride.status !== 'PICKED_UP') continue;
      const trail = this.trails.get(ride.id) ?? [];
      const last = trail.at(-1);
      // En dessous de 20 m, c'est le tremblement du GPS, pas un déplacement.
      if (!last || straightKm({ lat: last[0], lng: last[1] }, point) > 0.02) {
        trail.push([point.lat, point.lng]);
        this.trails.set(ride.id, trail.length > 1200 ? thin(trail, 600) : trail);
      }
    }
    if (now.getTime() - (this.saved.get(rider.id) ?? 0) >= SAVE_EVERY_MS) {
      this.saved.set(rider.id, now.getTime());
      await this.store.riders.put(rider.id, { position: { ...point, at: now } });
    }
  }

  /** Dernière position connue et trajet restant d'une course en main. */
  async of(ride: Ride): Promise<Live | null> {
    if (!ride.riderId || (ride.status !== 'ASSIGNED' && ride.status !== 'PICKED_UP')) return null;
    let fix = this.fixes.get(ride.riderId) ?? null;
    if (!fix) {
      const saved = (await this.store.riders.get(ride.riderId))?.position;
      if (saved) {
        fix = { lat: saved.lat, lng: saved.lng, at: new Date(saved.at) };
        this.fixes.set(ride.riderId, fix);
      }
    }
    if (!fix || Date.now() - fix.at.getTime() > FRESH_MS) return null;

    const stop = ride.status === 'ASSIGNED' ? ride.pickup : ride.dropoff;
    if (stop.lat === null || stop.lng === null) return { ...fix, km: 0, minutes: 0, path: [] };
    const target = { lat: stop.lat, lng: stop.lng };
    const plan = this.plans.get(ride.id);
    const stale =
      !plan ||
      plan.target !== ride.status ||
      (Date.now() - plan.at > REPLAN_MS && straightKm(plan.from, fix) > 0.03) ||
      straightKm(plan.from, fix) > REPLAN_KM;
    if (!stale) return { ...fix, km: plan.km, minutes: plan.minutes, path: plan.path };

    const route = await this.map.route(fix, target);
    this.plans.set(ride.id, { from: fix, km: route.km, minutes: route.minutes, path: route.path, at: Date.now(), target: ride.status });
    return { ...fix, km: route.km, minutes: route.minutes, path: route.path };
  }

  positionOf(rider: Rider): Fix | null {
    const fix = this.fixes.get(rider.id) ?? (rider.position ? { ...rider.position, at: new Date(rider.position.at) } : null);
    return fix && Date.now() - fix.at.getTime() <= FRESH_MS ? fix : null;
  }

  /** La course change de mains ou d'état : ses courses sont à relire. */
  changed(riderId: string | null): void {
    if (!riderId) return;
    this.rides.delete(riderId);
    this.reading.delete(riderId);
  }

  /** Trajet réellement parcouru, rendu une fois à la clôture. */
  finish(rideId: string): { trail: Path; km: number } {
    const trail = thin(this.trails.get(rideId) ?? []);
    this.trails.delete(rideId);
    this.plans.delete(rideId);
    return { trail, km: Math.round(pathKm(trail) * 10) / 10 };
  }

  private async inHand(riderId: string): Promise<Ride[]> {
    const known = this.rides.get(riderId);
    if (known && Date.now() - known.at < RIDES_MS) return known.list;
    const mine = Symbol(riderId);
    this.reading.set(riderId, mine);
    const list = await this.store.rides.where('riderOpen', ['==', riderId]);
    if (this.reading.get(riderId) === mine) this.rides.set(riderId, { at: Date.now(), list });
    return list;
  }
}
