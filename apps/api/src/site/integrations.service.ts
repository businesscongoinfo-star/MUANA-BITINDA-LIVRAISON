import { BadRequestException, Injectable } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';

/**
 * Clés d'API gérées par l'administration, sans redéploiement.
 *
 * Deux familles sont stockées dans `meta/integrations` :
 *
 *  - **SMS** : fournisseur, identifiant, clé secrète, numéro d'expéditeur —
 *    l'envoi (`SmsService`) lit ce document **avant** les variables
 *    d'environnement, donc le super administrateur peut brancher Twilio (ou un
 *    autre fournisseur au même format) depuis l'écran Réglages ;
 *  - **services personnalisés** : une liste libre (nom, URL, clé) pour les
 *    autres API que l'équipe branche au fil de l'eau.
 *
 * Aucun secret ne sort d'`readStatus()` : l'écran affiche des booléens
 * (`accountSidSet`, `keySet`) à la place des valeurs. En écriture, un champ
 * secret **vide** conserve la valeur déjà enregistrée — on ne ressaisit pas
 * le jeton pour cocher une case.
 */

const DOC = 'integrations';

export const SMS_PROVIDERS = ['twilio', 'africastalking', 'brevo'] as const;
export type SmsProvider = (typeof SMS_PROVIDERS)[number];

export class SmsIntegrationDto {
  @IsOptional() @IsBoolean() enabled?: boolean;

  @IsOptional() @IsIn(SMS_PROVIDERS) provider?: SmsProvider;

  /** Account SID Twilio, ou nom d'utilisateur Africa's Talking. */
  @IsOptional() @IsString() @MaxLength(200) accountSid?: string;

  /** Auth token — jamais renvoyé par l'API. */
  @IsOptional() @IsString() @MaxLength(300) authToken?: string;

  /** Numéro (`+242…`) ou nom d'expéditeur, selon le fournisseur. */
  @IsOptional() @IsString() @MaxLength(40) from?: string;
}

export class CustomApiDto {
  @IsOptional() @IsString() @MaxLength(60) id?: string;

  @IsString() @MaxLength(120) name!: string;

  @IsString() @MaxLength(300) url!: string;

  /** Clé secrète du service — remplie une fois, jamais relue. */
  @IsOptional() @IsString() @MaxLength(300) key?: string;
}

export class IntegrationsDto {
  @IsOptional() @ValidateNested() @Type(() => SmsIntegrationDto)
  sms?: SmsIntegrationDto;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CustomApiDto)
  custom?: CustomApiDto[];
}

type StoredSms = {
  enabled?: boolean;
  provider?: string;
  accountSid?: string;
  authToken?: string;
  from?: string;
};

type StoredCustom = { id: string; name: string; url: string; key: string };

type Stored = { sms?: StoredSms; custom?: StoredCustom[] };

/** État sans secret, tel que l'écran Réglages le reçoit. */
export type IntegrationsStatus = {
  sms: {
    enabled: boolean;
    provider: string | null;
    configured: boolean;
    from: string | null;
    accountSidSet: boolean;
    authTokenSet: boolean;
  };
  custom: { id: string; name: string; url: string; keySet: boolean }[];
};

/** Credentials réels, uniquement pour l'envoi côté serveur. */
export type SmsCredentials = {
  provider: SmsProvider;
  accountSid: string;
  authToken: string;
  from: string;
};

/**
 * Clés utilisables, ou `null` s'il en manque une. Brevo n'a pas d'identifiant ;
 * l'expéditeur est facultatif chez Africa's Talking.
 */
function credentialsOf(sms: StoredSms | null | undefined): SmsCredentials | null {
  if (!sms?.authToken) return null;
  // « bulk » : ancien choix de l'écran, qui passait en réalité par Twilio.
  const provider = SMS_PROVIDERS.find((item) => item === sms.provider) ?? 'twilio';
  if (provider !== 'brevo' && !sms.accountSid) return null;
  if (provider !== 'africastalking' && !sms.from) return null;
  return {
    provider,
    accountSid: sms.accountSid ?? '',
    authToken: sms.authToken,
    from: sms.from ?? '',
  };
}

@Injectable()
export class IntegrationsService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  private async readDoc(): Promise<Stored> {
    if (!this.firestore.ready) return {};
    try {
      const snapshot = await this.db
        .collection(COLLECTIONS.meta)
        .doc(DOC)
        .get();
      return (snapshot.exists ? (snapshot.data() ?? {}) : {}) as Stored;
    } catch {
      // Base indisponible : on retombe sur l'environnement, jamais de crash.
      return {};
    }
  }

  /** Configuration Twilio offerte par l'environnement (`TWILIO_*`). */
  private envSms(): StoredSms | null {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_SMS_FROM;
    return accountSid && authToken && from
      ? { accountSid, authToken, from, provider: 'twilio' }
      : null;
  }

  /**
   * Credentials d'envoi : Firestore d'abord, variables d'environnement
   * ensuite. `null` = aucun transport → l'envoi tombe en dry-run.
   */
  async smsCredentials(): Promise<SmsCredentials | null> {
    const stored = await this.readDoc();
    return credentialsOf(stored.sms) ?? credentialsOf(this.envSms());
  }

  /** État affiché dans Réglages — **aucun secret** ne sort d'ici. */
  async readStatus(): Promise<IntegrationsStatus> {
    const stored = await this.readDoc();
    const sms = stored.sms ?? {};
    const env = this.envSms();
    const active = credentialsOf(sms) ?? credentialsOf(env);
    return {
      sms: {
        enabled: sms.enabled ?? process.env.NOTIFY_SMS === '1',
        provider: active?.provider ?? sms.provider ?? null,
        configured: active !== null,
        from: sms.from ?? env?.from ?? null,
        accountSidSet: Boolean(sms.accountSid),
        authTokenSet: Boolean(sms.authToken),
      },
      custom: (stored.custom ?? []).map((entry) => ({
        id: entry.id,
        name: entry.name,
        url: entry.url,
        keySet: Boolean(entry.key),
      })),
    };
  }

  /** Les SMS partent-ils (case cochée) ? L'absence de transport reste gérée
   * par `SmsService`, qui journalise en dry-run au lieu d'échouer. */
  async smsEnabled(): Promise<boolean> {
    return (await this.readStatus()).sms.enabled;
  }

  /**
   * Enregistre les clés. Un champ secret vide **conserve** la valeur
   * précédente : la liste affiche « déjà enregistré » et on ne ressaisit pas
   * le jeton pour modifier un autre champ.
   */
  async update(dto: IntegrationsDto): Promise<IntegrationsStatus> {
    const stored = await this.readDoc();

    if (dto.sms) {
      const incoming: StoredSms = {};
      for (const [key, value] of Object.entries(dto.sms)) {
        if (value === undefined || value === '') continue;
        Object.assign(incoming, { [key]: value });
      }
      // Changer de fournisseur : les clés de l'ancien ne valent rien chez le nouveau.
      const changed = incoming.provider && stored.sms?.provider !== incoming.provider;
      const merged: StoredSms = changed
        ? { accountSid: '', authToken: '', from: '', ...incoming }
        : { ...stored.sms, ...incoming };

      if (merged.enabled) {
        merged.provider ??= 'twilio';
        if (!credentialsOf(merged)) {
          throw new BadRequestException(
            'Pour activer les SMS, remplissez tous les champs demandés par le fournisseur choisi.',
          );
        }
      }
      stored.sms = merged;
    }

    if (dto.custom !== undefined) {
      const previous = stored.custom ?? [];
      const list: StoredCustom[] = [];
      const seen = new Set<string>();
      for (const entry of dto.custom) {
        const name = (entry.name ?? '').trim();
        const url = (entry.url ?? '').trim();
        // Ligne entièrement vidée par l'interface = service retiré.
        if (!name && !url) continue;
        if (!name || !url) {
          throw new BadRequestException(
            'Chaque service API a besoin d’un nom et d’une URL.',
          );
        }
        if (!/^https?:\/\//i.test(url)) {
          throw new BadRequestException(
            `URL invalide pour « ${name} » : elle doit commencer par http:// ou https://.`,
          );
        }
        const id = (entry.id ?? '').trim() || randomId();
        if (seen.has(id)) continue;
        seen.add(id);
        const kept = previous.find((item) => item.id === id);
        list.push({
          id,
          name,
          url,
          // Clé vide = on garde celle déjà enregistrée.
          key: (entry.key ?? '').trim() || kept?.key || '',
        });
      }
      stored.custom = list;
    }

    if (!this.firestore.ready) {
      throw new BadRequestException(
        'Base de données indisponible : les clés API ne peuvent pas être enregistrées pour le moment.',
      );
    }

    try {
      await this.db
        .collection(COLLECTIONS.meta)
        .doc(DOC)
        .set(stored, { merge: true });
    } catch {
      throw new BadRequestException(
        'Enregistrement impossible : la base de données ne répond pas.',
      );
    }

    return this.readStatus();
  }
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}
