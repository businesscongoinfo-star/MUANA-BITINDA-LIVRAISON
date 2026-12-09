import { BadRequestException, Injectable } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';

/**
 * Un point de contact public : un bureau, un numéro, un WhatsApp.
 *
 * `label` est le nom affiché (« Brazzaville », « Guangzhou ») ; un même bureau
 * peut avoir plusieurs personnes joignables, donc plusieurs entrées. Les champs
 * sont volontairement libres en texte : les numéros s'écrivent comme les
 * clients les composent (« +242 06 417 79 09 »).
 */
export class SiteContactDto {
  /** Nom du bureau ou de la personne joignable. */
  @IsString() @MaxLength(80) label!: string;
  /** Numéro tel: ; obligatoire, c'est lui qui rend le contact utile. */
  @IsString() @MaxLength(32) phone!: string;
  /** Numéro WhatsApp ; vide = le numéro de téléphone est utilisé. */
  @IsOptional() @IsString() @MaxLength(32) whatsapp?: string;
  /** Ville ou pays, pour situer le bureau (facultatif). */
  @IsOptional() @IsString() @MaxLength(80) location?: string;
  /** Horaires propres au bureau (facultatif, sinon ceux du siège). */
  @IsOptional() @IsString() @MaxLength(120) hours?: string;
}

/**
 * Informations du site, modifiables depuis Réglages.
 *
 * Un déménagement d'agence, un nouveau numéro WhatsApp ou une adresse de
 * support ne doivent pas exiger un redéploiement : ces valeurs vivent dans
 * Firestore (`meta/site`) et alimentent le pied de page, la page contact, les
 * e-mails et le reçu. Les variables d'environnement restent le repli quand
 * rien n'a encore été enregistré.
 */
export class SiteSettingsDto {
  @IsOptional() @IsString() @MaxLength(120) brandName?: string;
  @IsOptional() @IsString() @MaxLength(400) tagline?: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsEmail() @MaxLength(160) supportEmail?: string;
  /**
   * Numéro principal (premier contact de la liste).
   *
   * Conservé pour les écrans qui n'affichent qu'un seul numéro — en-tête du
   * site, bouton flottant — et pour les anciens documents Firestore, dont la
   * liste `contacts` est reconstruite à la lecture.
   */
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsString() @MaxLength(32) whatsapp?: string;
  /**
   * Coordonnées des bureaux, sans limite de nombre.
   *
   * Un transporteur a un numéro par agence (Brazzaville, Pointe-Noire, Chine,
   * Turquie…) : trois champs fixes ne suffisaient pas. Le premier contact est
   * le numéro principal du site ; `whatsapp` vaut son numéro WhatsApp, ou son
   * numéro de téléphone à défaut.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SiteContactDto)
  contacts?: SiteContactDto[];
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) country?: string;
  @IsOptional() @IsString() @MaxLength(400) hours?: string;
  @IsOptional() @IsString() @MaxLength(300) facebook?: string;
  @IsOptional() @IsString() @MaxLength(300) instagram?: string;
  @IsOptional() @IsString() @MaxLength(300) linkedin?: string;
  /**
   * Langue proposée par défaut sur la vitrine.
   *
   * Un visiteur qui n'a rien choisi voit le site dans cette langue ; son choix
   * personnel (cookie) reste prioritaire. Trois langues : français, anglais,
   * portugais.
   */
  @IsOptional() @IsIn(['fr', 'en', 'pt']) defaultLocale?: string;
}

export type SiteSettings = {
  brandName: string;
  tagline: string;
  email: string;
  supportEmail: string;
  /** Numéro principal = `contacts[0].phone`. */
  phone: string;
  /** WhatsApp principal = `contacts[0].whatsapp`. */
  whatsapp: string;
  /** Bureaux joignables : au moins un, sans plafond de nombre. */
  contacts: SiteContact[];
  address: string;
  city: string;
  country: string;
  hours: string;
  facebook: string;
  instagram: string;
  linkedin: string;
  /** Langue par défaut de la vitrine (`fr`, `en`, `pt`). */
  defaultLocale: string;
};

/** Un contact public normalisé (tous les champs présents). */
export type SiteContact = {
  label: string;
  phone: string;
  whatsapp: string;
  location: string;
  hours: string;
};

export const DEFAULT_SITE: SiteSettings = {
  brandName: 'NATAPHIL GLOBAL LOGISTICS',
  tagline:
    'Fret aérien et routier vers le Congo et toute l’Afrique centrale, depuis la Chine, la Turquie, les Émirats, le Nigeria et le Cameroun.',
  email: 'contact@muanabitinda.site',
  supportEmail: 'contact@muanabitinda.site',
  phone: '+242 06 000 00 01',
  whatsapp: '+242 06 000 00 01',
  contacts: [
    {
      label: 'Brazzaville',
      phone: '+242 06 000 00 01',
      whatsapp: '+242 06 000 00 01',
      location: 'Congo',
      hours: '',
    },
    {
      label: 'Pointe-Noire',
      phone: '+242 06 000 00 02',
      whatsapp: '+242 06 000 00 02',
      location: 'Congo',
      hours: '',
    },
  ],
  address: 'Agence centrale, Brazzaville',
  city: 'Brazzaville',
  country: 'Congo',
  hours: 'Lundi – samedi, 8h – 18h',
  facebook: '',
  instagram: '',
  linkedin: '',
  defaultLocale: 'fr',
};

/**
 * Numéros acceptés : chiffres, `+`, espaces, parenthèses, points et tirets.
 *
 * Même règle que le formulaire d'administration : un numéro qui ne peut pas
 * être composé n'a rien à faire sur le site public.
 */
const PHONE_PATTERN = /^\+?[\d\s().-]{6,32}$/;

/** Nettoie une entrée de contact ; `null` si elle est inutilisable. */
function normalizeContact(
  raw: Partial<SiteContact> | null | undefined,
): SiteContact | null {
  if (!raw || typeof raw !== 'object') return null;

  const read = (value: unknown, max: number) =>
    typeof value === 'string' ? value.trim().slice(0, max) : '';

  const label = read(raw.label, 80);
  const phone = read(raw.phone, 32);
  if (!phone) return null;

  const whatsapp = read(raw.whatsapp, 32);
  return {
    label: label || phone,
    phone,
    // Un contact sans WhatsApp reste joignable par téléphone : le bouton
    // WhatsApp réutilise alors le numéro, plutôt que de disparaître.
    whatsapp: whatsapp || phone,
    location: read(raw.location, 80),
    hours: read(raw.hours, 120),
  };
}

/** Reprend `phone` / `whatsapp` / `phoneSouth` des documents antérieurs. */
function legacyContacts(stored: Partial<SiteSettings>): SiteContact[] {
  const helpers = [stored.phone, stored.whatsapp];
  const primary = helpers
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .find((value) => value);

  const contacts: SiteContact[] = [];
  if (primary) {
    contacts.push({
      label: stored.city?.trim() || 'Siège',
      phone: primary,
      whatsapp:
        typeof stored.whatsapp === 'string' && stored.whatsapp.trim()
          ? stored.whatsapp.trim()
          : primary,
      location: stored.country?.trim() || '',
      hours: '',
    });
  }

  const south = (stored as { phoneSouth?: string }).phoneSouth;
  if (typeof south === 'string' && south.trim()) {
    contacts.push({
      label: 'Pointe-Noire',
      phone: south.trim(),
      whatsapp: south.trim(),
      location: stored.country?.trim() || '',
      hours: '',
    });
  }

  return contacts;
}

const DOC = 'site';

@Injectable()
export class SiteService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  /** Réglages effectifs : Firestore, sinon valeurs par défaut. */
  async read(): Promise<SiteSettings> {
    let stored: Partial<SiteSettings> = {};

    if (this.firestore.ready) {
      try {
        const snapshot = await this.db
          .collection(COLLECTIONS.meta)
          .doc(DOC)
          .get();
        if (snapshot.exists) {
          stored = (snapshot.data() ?? {}) as Partial<SiteSettings>;
        }
      } catch {
        // Base indisponible : on affiche les valeurs par défaut plutôt que
        // casser la page publique.
      }
    }

    const merged = { ...DEFAULT_SITE } as SiteSettings;
    for (const [key, value] of Object.entries(stored)) {
      if (key === 'contacts') continue;
      if (key === 'phoneSouth') continue;
      if (!(key in DEFAULT_SITE)) continue;
      if (typeof value !== 'string') continue;
      // Une valeur vidée depuis Réglages doit rester vidée : sinon un lien
      // social supprimé réapparaîtrait à chaque lecture.
      merged[key as Exclude<keyof SiteSettings, 'contacts'>] = value.trim();
    }

    // La liste de contacts fait foi : un document antérieur (trois champs
    // fixes) est converti à la lecture, sans migration manuelle en base.
    const storedContacts = Array.isArray(stored.contacts)
      ? stored.contacts
      : null;
    const contacts = (storedContacts ?? legacyContacts(stored))
      .map((entry) => normalizeContact(entry))
      .filter((entry): entry is SiteContact => entry !== null);

    merged.contacts =
      contacts.length > 0 ? contacts : DEFAULT_SITE.contacts;

    // Les champs indispensables au fonctionnement (identité, adresses servant
    // aux e-mails et au suivi) ne peuvent pas être vides : ils reprennent leur
    // valeur par défaut plutôt que de laisser un site sans contact.
    for (const key of ['brandName', 'email'] as const) {
      if (!merged[key]) merged[key] = DEFAULT_SITE[key];
    }

    // `phone` / `whatsapp` sont dérivés : un seul numéro à corriger, jamais
    // deux endroits qui divergent.
    merged.phone = merged.contacts[0].phone;
    merged.whatsapp = merged.contacts[0].whatsapp;

    // Une adresse de support vide vaut l'adresse de contact.
    if (!merged.supportEmail) merged.supportEmail = merged.email;
    return merged;
  }

  /** Enregistre les informations publiques (fusion, jamais d'écrasement à vide). */
  async update(dto: SiteSettingsDto): Promise<SiteSettings> {
    if (!this.firestore.ready) {
      throw new BadRequestException(
        'Base de données indisponible : les informations du site ne peuvent pas être enregistrées pour le moment.',
      );
    }

    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (typeof value === 'string') patch[key] = value.trim();
    }

    for (const link of ['facebook', 'instagram', 'linkedin'] as const) {
      const value = patch[link] as string | undefined;
      if (value && !/^https:\/\//i.test(value)) {
        throw new BadRequestException(
          `Le lien ${link} doit commencer par https://`,
        );
      }
    }

    // Liste de contacts : elle remplace l'ancienne en entier (une suppression
    // d'agence doit vraiment disparaître), et chaque numéro est vérifié.
    if (Array.isArray(dto.contacts)) {
      const contacts: SiteContact[] = [];
      for (const [index, entry] of dto.contacts.entries()) {
        const contact = normalizeContact(entry);
        if (!contact) {
          throw new BadRequestException(
            `Contact ${index + 1} : le numéro de téléphone est vide.`,
          );
        }
        if (!PHONE_PATTERN.test(contact.phone)) {
          throw new BadRequestException(
            `Contact « ${contact.label} » : numéro de téléphone invalide.`,
          );
        }
        if (!PHONE_PATTERN.test(contact.whatsapp)) {
          throw new BadRequestException(
            `Contact « ${contact.label} » : numéro WhatsApp invalide.`,
          );
        }
        contacts.push(contact);
      }

      if (contacts.length === 0) {
        throw new BadRequestException(
          'Le site doit garder au moins un numéro joignable.',
        );
      }

      patch.contacts = contacts;
      // Champs historiques maintenus pour les documents déjà lus par d'autres
      // services ; ils reflètent le premier contact.
      patch.phone = contacts[0].phone;
      patch.whatsapp = contacts[0].whatsapp;
    } else if (typeof patch.phone === 'string' || typeof patch.whatsapp === 'string') {
      // Ancien formulaire (un seul numéro) : on met à jour le contact
      // principal plutôt que d'écrire des champs orphelins.
      const current = await this.read();
      const contacts = [...current.contacts];
      const first = { ...contacts[0] };
      if (typeof patch.phone === 'string' && patch.phone) {
        first.phone = patch.phone;
        if (!patch.whatsapp) first.whatsapp = patch.phone;
      }
      if (typeof patch.whatsapp === 'string' && patch.whatsapp) {
        first.whatsapp = patch.whatsapp;
      }
      if (!PHONE_PATTERN.test(first.phone) || !PHONE_PATTERN.test(first.whatsapp)) {
        throw new BadRequestException('Numéro de téléphone invalide.');
      }
      contacts[0] = first;
      patch.contacts = contacts;
      patch.phone = first.phone;
      patch.whatsapp = first.whatsapp;
    }

    await this.db
      .collection(COLLECTIONS.meta)
      .doc(DOC)
      .set({ ...patch, updatedAt: new Date() }, { merge: true });

    return this.read();
  }
}
