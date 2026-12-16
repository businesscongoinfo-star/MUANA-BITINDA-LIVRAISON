import { BadRequestException, Injectable } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';

/**
 * Contenus publics modifiables sans redéploiement.
 *
 * Les textes de l'accueil (titre, accroche, boutons…) vivent par défaut dans
 * les dictionnaires i18n. Ce service stocke dans `meta/content` des
 * **surcharges** par langue : clé pointée (`hero.titleTop`) → texte. Le site
 * public lit la surcharge quand elle existe, sinon le dictionnaire fait foi —
 * un champ vidé repasse donc automatiquement au texte d'origine.
 *
 * L'écriture est réservée à `settings.manage` (super administrateur) ; la
 * lecture est ouverte, comme `GET /site`, puisque l'accueil en a besoin pour
 * un visiteur anonyme.
 */

const DOC = 'content';

/** Langues du site (miroir de `@mb/shared`). */
const LOCALES = ['fr', 'en', 'pt'] as const;
type ContentLocale = (typeof LOCALES)[number];

/** `hero.titleTop`, `commitments.title`… — une clé, un point au minimum. */
const KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
const MAX_KEYS = 80;
const MAX_VALUE = 800;

export type PublicContent = Partial<Record<ContentLocale, Record<string, string>>>;

/** Reçu de l'interface : les valeurs vides suppriment la surcharge. */
export type ContentDto = Partial<Record<ContentLocale, Record<string, unknown>>>;

@Injectable()
export class ContentService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  /** Surcharges publiques (document entier, jamais de secret dedans). */
  async read(): Promise<PublicContent> {
    if (!this.firestore.ready) return {};
    try {
      const snapshot = await this.db.collection(COLLECTIONS.meta).doc(DOC).get();
      if (!snapshot.exists) return {};
      const raw = (snapshot.data() ?? {}) as Record<string, unknown>;
      const result: PublicContent = {};
      for (const locale of LOCALES) {
        const entry = raw[locale];
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          result[locale] = clean(entry as Record<string, unknown>);
        }
      }
      return result;
    } catch {
      return {};
    }
  }

  /**
   * Applique les modifications langue par langue.
   *
   * Une valeur **vide** supprime la clé : l'admin remet le texte du
   * dictionnaire en un clic. Une langue absente du DTO n'est pas touchée.
   */
  async update(dto: ContentDto): Promise<PublicContent> {
    const current = await this.read();
    const next: PublicContent = { ...current };

    for (const locale of LOCALES) {
      const patch = dto[locale];
      if (patch === undefined) continue;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new BadRequestException(`Contenu invalide pour « ${locale} ».`);
      }

      const merged: Record<string, string> = { ...(current[locale] ?? {}) };
      const entries = Object.entries(patch);
      if (entries.length > MAX_KEYS) {
        throw new BadRequestException('Trop de clés de contenu d’un coup.');
      }

      for (const [key, rawValue] of entries) {
        if (!KEY_PATTERN.test(key) || key.length > 60) {
          throw new BadRequestException(`Clé de contenu invalide : « ${key} ».`);
        }
        const value =
          typeof rawValue === 'string' ? rawValue.trim() : String(rawValue ?? '').trim();
        if (!value) {
          delete merged[key];
          continue;
        }
        if (value.length > MAX_VALUE) {
          throw new BadRequestException(
            `Texte trop long pour « ${key} » (800 caractères maximum).`,
          );
        }
        merged[key] = value;
      }
      next[locale] = merged;
    }

    if (!this.firestore.ready) {
      throw new BadRequestException(
        'Base de données indisponible : les contenus ne peuvent pas être enregistrés pour le moment.',
      );
    }

    try {
      await this.db
        .collection(COLLECTIONS.meta)
        .doc(DOC)
        .set(next as Record<string, unknown>, { merge: true });
    } catch {
      throw new BadRequestException(
        'Enregistrement impossible : la base de données ne répond pas.',
      );
    }

    return this.read();
  }
}

/** Ne garde que les paires chaîne → chaîne du document stocké. */
function clean(entry: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === 'string' && value && KEY_PATTERN.test(key)) {
      result[key] = value;
    }
  }
  return result;
}
