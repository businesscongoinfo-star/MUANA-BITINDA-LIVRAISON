import { Injectable } from '@nestjs/common';
import { MapService, pathKm, straightKm, thin } from './map.service.js';
import { MotoStore } from './moto.store.js';
import type { Path, Point, Ride, Rider } from './moto.types.js';

type Fix = Point & { at: Date };
type Live = Fix & { km: number | null; minutes: number | null; path: Path; late: boolean };
type Plan = { from: Point; km: number; minutes: number; path: Path; at: number; target: string };

/** Une position plus ancienne n'est plus « en direct ». */
const FRESH_MS = 3 * 60_000;
/** Signal perdu : le client garde la dernière position ce temps-là, sans délai annoncé. */
const LOST_MS = 30 * 60_000;
/** L'équipe cherche un motard qui ne répond plus : elle garde sa position du jour. */
const LAST_MS = 12 * 60 * 60_000;
const FLEET_MS = 60_000;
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
  /** Carte de l'équipe : relue toutes les dix secondes par chaque écran, lue en base une fois par minute. */
  private crew: { at: number; list: Promise<[Rider[], Ride[]]> } | null = null;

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
    if (!fix) return null;
    const age = Date.now() - fix.at.getTime();
    if (age > FRESH_MS) {
      // Avant de recevoir la course, où était le motard ne regarde pas le client.
      const given = ride.timeline.findLast((step) => step.status === 'ASSIGNED')?.at;
      const known = age <= LOST_MS && given && fix.at.getTime() >= new Date(given).getTime();
      return known ? { ...fix, km: null, minutes: null, path: [], late: true } : null;
    }

    const stop = ride.status === 'ASSIGNED' ? ride.pickup : ride.dropoff;
    if (stop.lat === null || stop.lng === null) return { ...fix, km: null, minutes: null, path: [], late: false };
    const target = { lat: stop.lat, lng: stop.lng };
    const plan = this.plans.get(ride.id);
    const stale =
      !plan ||
      plan.target !== ride.status ||
      (Date.now() - plan.at > REPLAN_MS && straightKm(plan.from, fix) > 0.03) ||
      straightKm(plan.from, fix) > REPLAN_KM;
    if (!stale) return { ...fix, km: plan.km, minutes: plan.minutes, path: plan.path, late: false };

    const route = await this.map.route(fix, target);
    this.plans.set(ride.id, { from: fix, km: route.km, minutes: route.minutes, path: route.path, at: Date.now(), target: ride.status });
    return { ...fix, km: route.km, minutes: route.minutes, path: route.path, late: false };
  }

  positionOf(rider: Rider, maxAge = FRESH_MS): Fix | null {
    const fix = this.fixes.get(rider.id) ?? (rider.position ? { ...rider.position, at: new Date(rider.position.at) } : null);
    return fix && Date.now() - fix.at.getTime() <= maxAge ? fix : null;
  }

  /**
   * Motards et courses en main, pour la carte en direct.
   *
   * En pause et sans course, un motard ne travaille pas : son nom reste dans la
   * liste, sa position n'est plus montrée à personne.
   */
  async fleet() {
    const [riders, rides] = await this.crewNow();
    return riders
      .filter((rider) => rider.active)
      .map((rider) => {
        const inHand = rides.filter((ride) => ride.riderOpen === rider.id);
        const state = inHand.length > 0 ? ('RIDING' as const) : rider.available ? ('FREE' as const) : ('OFF' as const);
        const position = state === 'OFF' ? null : this.positionOf(rider, LAST_MS);
        return { rider, inHand, state, position, live: Boolean(position && this.positionOf(rider)) };
      });
  }

  private crewNow(): Promise<[Rider[], Ride[]]> {
    if (!this.crew || Date.now() - this.crew.at >= FLEET_MS) {
      const list = Promise.all([this.store.riders.list(), this.store.rides.where('riderOpen', ['>', ''])]);
      const crew = { at: Date.now(), list };
      this.crew = crew;
      // Une lecture en panne ne doit pas rester une minute en mémoire.
      list.catch(() => this.crew === crew && (this.crew = null));
    }
    return this.crew.list;
  }

  /** La course change de mains ou d'état : ses courses sont à relire. */
  changed(riderId: string | null): void {
    this.crew = null;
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
