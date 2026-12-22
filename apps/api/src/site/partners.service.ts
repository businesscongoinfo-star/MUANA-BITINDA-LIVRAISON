import { BadRequestException, Injectable } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';

/**
 * Partenaires de la page publique : logo, nom, pays.
 *
 * Liste courte gérée par les administrateurs depuis `/admin/partenaires` :
 * le site public la défile dans un bandeau (avec les54 pays africains).
 * Stockage : document `meta/partners` — même poche que les surcharges de
 * contenus, aucun secret dedans.
 */

const DOC = 'partners';
const MAX_PARTNERS = 60;
const MAX_NAME = 80;
const MAX_LOGO_URL = 400;

export type Partner = {
  id: string;
  name: string;
  /** Code ISO alpha-2 du pays du partenaire (drapeau + nom). */
  country: string;
  /** URL du logo (photo) déjà téléversée via `/files/photo`. */
  logoUrl: string;
  /** Inactif = masqué du public, conservé dans l'admin. */
  active: boolean;
};

type StoredDoc = { partners?: Partner[] };

@Injectable()
export class PartnersService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  /** Liste complète (admin). */
  async readAll(): Promise<Partner[]> {
    if (!this.firestore.ready) return [];
    try {
      const snapshot = await this.db
        .collection(COLLECTIONS.meta)
        .doc(DOC)
        .get();
      const raw = (snapshot.data() ?? {}) as StoredDoc;
      return Array.isArray(raw.partners) ? raw.partners.filter(valid) : [];
    } catch {
      return [];
    }
  }

  /** Liste publique : actifs uniquement, dans l'ordre d'affichage. */
  async readPublic(): Promise<Partner[]> {
    return (await this.readAll()).filter((partner) => partner.active);
  }

  /**
   * Remplace la liste entière (sauvegarde unique de l'écran admin).
   * Les ids manquants sont générés — l'admin ajoute une ligne, l'API
   * l'identifie.
   */
  async replace(input: unknown): Promise<Partner[]> {
    const body =
      input && typeof input === 'object' && 'partners' in input
        ? (input as { partners: unknown }).partners
        : input;
    if (!Array.isArray(body)) {
      throw new BadRequestException('Liste de partenaires invalide.');
    }
    if (body.length > MAX_PARTNERS) {
      throw new BadRequestException(
        `Trop de partenaires : ${MAX_PARTNERS} au maximum.`,
      );
    }

    const partners: Partner[] = body.map((raw, index) => {
      if (!raw || typeof raw !== 'object') {
        throw new BadRequestException(`Partenaire ${index + 1} invalide.`);
      }
      const item = raw as Record<string, unknown>;
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name || name.length > MAX_NAME) {
        throw new BadRequestException(
          `Partenaire ${index + 1} : nom requis (${MAX_NAME} caractères max).`,
        );
      }
      const country =
        typeof item.country === 'string' ? item.country.trim().toUpperCase() : '';
      if (!/^[A-Z]{2}$/.test(country)) {
        throw new BadRequestException(
          `Partenaire ${index + 1} : code pays à deux lettres attendu.`,
        );
      }
      const logoUrl =
        typeof item.logoUrl === 'string' ? item.logoUrl.trim() : '';
      if (logoUrl.length > MAX_LOGO_URL) {
        throw new BadRequestException(
          `Partenaire ${index + 1} : adresse de logo trop longue.`,
        );
      }
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `p${Date.now().toString(36)}${index}`;
      return {
        id,
        name,
        country,
        logoUrl,
        active: item.active !== false,
      };
    });

    if (this.firestore.ready) {
      await this.db
        .collection(COLLECTIONS.meta)
        .doc(DOC)
        .set({ partners, updatedAt: new Date().toISOString() });
    }
    return partners;
  }
}

/** Garde-fou à la lecture : un document corrompu ne casse pas la page. */
function valid(partner: unknown): partner is Partner {
  if (!partner || typeof partner !== 'object') return false;
  const item = partner as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.country === 'string' &&
    typeof item.logoUrl === 'string' &&
    typeof item.active === 'boolean'
  );
}
