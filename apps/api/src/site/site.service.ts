import { BadRequestException, Injectable } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';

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
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsString() @MaxLength(32) whatsapp?: string;
  /** Numéro de l'agence de Pointe-Noire, affiché dans le pied de page. */
  @IsOptional() @IsString() @MaxLength(32) phoneSouth?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) country?: string;
  @IsOptional() @IsString() @MaxLength(400) hours?: string;
  @IsOptional() @IsString() @MaxLength(300) facebook?: string;
  @IsOptional() @IsString() @MaxLength(300) instagram?: string;
  @IsOptional() @IsString() @MaxLength(300) linkedin?: string;
}

export type SiteSettings = Required<Omit<SiteSettingsDto, never>>;

export const DEFAULT_SITE: SiteSettings = {
  brandName: 'Muana Bitinda Logistique',
  tagline:
    'Fret aérien et routier vers le Congo et toute l’Afrique centrale, depuis la Chine, la Turquie, les Émirats, le Nigeria et le Cameroun.',
  email: 'contact@muanabitinda.site',
  supportEmail: 'contact@muanabitinda.site',
  phone: '+242 06 000 00 01',
  whatsapp: '+242 06 000 00 01',
  phoneSouth: '+242 06 000 00 02',
  address: 'Agence centrale, Brazzaville',
  city: 'Brazzaville',
  country: 'Congo',
  hours: 'Lundi – samedi, 8h – 18h',
  facebook: '',
  instagram: '',
  linkedin: '',
};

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
      if (!(key in DEFAULT_SITE)) continue;
      if (typeof value !== 'string') continue;
      // Une valeur vidée depuis Réglages doit rester vidée : sinon un lien
      // social supprimé réapparaîtrait à chaque lecture.
      merged[key as keyof SiteSettings] = value.trim();
    }

    // Les champs indispensables au fonctionnement (identité, adresses servant
    // aux e-mails et au suivi) ne peuvent pas être vides : ils reprennent leur
    // valeur par défaut plutôt que de laisser un site sans contact.
    for (const key of ['brandName', 'email', 'phone'] as const) {
      if (!merged[key]) merged[key] = DEFAULT_SITE[key];
    }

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

    const patch: Record<string, string> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (typeof value === 'string') patch[key] = value.trim();
    }

    for (const link of ['facebook', 'instagram', 'linkedin'] as const) {
      const value = patch[link];
      if (value && !/^https:\/\//i.test(value)) {
        throw new BadRequestException(
          `Le lien ${link} doit commencer par https://`,
        );
      }
    }

    await this.db
      .collection(COLLECTIONS.meta)
      .doc(DOC)
      .set({ ...patch, updatedAt: new Date() }, { merge: true });

    return this.read();
  }
}
