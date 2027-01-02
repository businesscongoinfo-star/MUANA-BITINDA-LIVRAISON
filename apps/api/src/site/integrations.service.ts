import { BadRequestException, Injectable } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsFQDN,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { brandName } from '../common/brand.js';
import type { MailContact } from '../notifications/mail-layout.js';
import { emailAddress, type MailTransport } from '../notifications/mail-transports.js';

/**
 * Clés d'API gérées par l'administration, sans redéploiement.
 *
 * Trois familles sont stockées dans `meta/integrations` :
 *
 *  - **e-mails** : fournisseur, clé, expéditeur, adresse de réponse et boîte de
 *    l'équipe, lus par `MailerService` avant les variables d'environnement ;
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

export const MAIL_PROVIDERS = ['brevo', 'resend', 'smtp'] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

/** Ports de messagerie seulement : ce formulaire ne doit pas sonder un réseau. */
export const SMTP_PORTS = [465, 587, 2525, 25];

const filled = (_: unknown, value: unknown) => value !== undefined && value !== '';

export class MailIntegrationDto {
  @IsOptional() @IsIn(MAIL_PROVIDERS) provider?: MailProvider;

  /** Clé d'API ou mot de passe SMTP — jamais renvoyé. Vide : conservé. */
  @IsOptional() @IsString() @MaxLength(300) apiKey?: string;

  /** SMTP seulement : serveur, port et identifiant donnés par l'hébergeur de la boîte. */
  @ValidateIf(filled) @IsFQDN({}, { message: 'Serveur SMTP invalide (exemple : smtp.exemple.com).' })
  @MaxLength(200)
  host?: string;

  @IsOptional() @IsIn(SMTP_PORTS, { message: 'Port SMTP accepté : 465, 587, 2525 ou 25.' })
  port?: number;

  @IsOptional() @IsString() @MaxLength(200) user?: string;

  @IsOptional() @IsString() @MaxLength(80) fromName?: string;

  @ValidateIf(filled) @IsEmail({}, { message: 'Adresse d’expéditeur invalide.' })
  @MaxLength(160)
  fromEmail?: string;

  /** Où arrivent les réponses des clients ; vide = adresse de contact du site. */
  @ValidateIf(filled) @IsEmail({}, { message: 'Adresse de réponse invalide.' })
  @MaxLength(160)
  replyTo?: string;

  /** Boîte prévenue des boutiques, retraits et devis à traiter. */
  @ValidateIf(filled) @IsEmail({}, { message: 'Adresse de l’équipe invalide.' })
  @MaxLength(160)
  teamEmail?: string;

  /** Efface la clé : les e-mails repassent aux variables d'environnement. */
  @IsOptional() @IsBoolean() disconnect?: boolean;
}

export class CustomApiDto {
  @IsOptional() @IsString() @MaxLength(60) id?: string;

  @IsString() @MaxLength(120) name!: string;

  @IsString() @MaxLength(300) url!: string;

  /** Clé secrète du service — remplie une fois, jamais relue. */
  @IsOptional() @IsString() @MaxLength(300) key?: string;
}

export class IntegrationsDto {
  @IsOptional() @ValidateNested() @Type(() => MailIntegrationDto)
  email?: MailIntegrationDto;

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

type StoredMail = {
  provider?: MailProvider;
  apiKey?: string;
  host?: string;
  port?: number;
  user?: string;
  fromName?: string;
  fromEmail?: string;
  replyTo?: string;
  teamEmail?: string;
};

type StoredCustom = { id: string; name: string; url: string; key: string };

type Stored = {
  email?: StoredMail;
  sms?: StoredSms;
  custom?: StoredCustom[];
  payment?: StoredPayment;
};

/** Passerelle de paiement. `enabled: false` coupe aussi les clés du serveur. */
export type StoredPayment = { enabled?: boolean; apiKey?: string; webhookSecret?: string };

/** État sans secret, tel que l'écran Réglages le reçoit. */
export type IntegrationsStatus = {
  email: {
    /** Au moins un fournisseur utilisable : les messages partent. */
    configured: boolean;
    provider: MailTransport['kind'] | null;
    /** `settings` : clé saisie à l'écran ; `env` : variable du serveur. */
    source: MailTransport['source'] | null;
    from: string | null;
    /** Expéditeur de test Resend : seul le titulaire du compte reçoit. */
    sandbox: boolean;
    saved: {
      provider: MailProvider | null;
      apiKeySet: boolean;
      host: string;
      port: number | null;
      user: string;
      fromName: string;
      fromEmail: string;
      replyTo: string;
      teamEmail: string;
    };
  };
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

/** Tout ce qu'il faut pour envoyer un e-mail, côté serveur seulement. */
export type MailConfig = {
  /** Dans l'ordre d'essai : le suivant sert quand le précédent refuse. */
  transports: MailTransport[];
  replyTo: string | null;
  teamTo: string | null;
  contact: MailContact;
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

  private readDoc(): Promise<Stored> {
    return this.readMeta<Stored>(DOC);
  }

  private async readMeta<T extends object>(id: string): Promise<Partial<T>> {
    if (!this.firestore.ready) return {};
    try {
      const snapshot = await this.db.collection(COLLECTIONS.meta).doc(id).get();
      return (snapshot.exists ? (snapshot.data() ?? {}) : {}) as Partial<T>;
    } catch {
      // Base indisponible : on retombe sur l'environnement, jamais de crash.
      return {};
    }
  }

  /**
   * Fournisseurs d'e-mails, dans l'ordre d'essai.
   *
   * Les Réglages d'abord, puis les API en HTTPS, puis SMTP : plusieurs
   * hébergeurs (dont l'offre gratuite de Render) bloquent les ports SMTP.
   */
  private transports(saved: StoredMail): MailTransport[] {
    const env = process.env;
    const account = env.RESEND_ACCOUNT_EMAIL?.trim()
      ? emailAddress(env.RESEND_ACCOUNT_EMAIL)
      : null;
    const envFrom = env.MAIL_FROM ?? env.RESEND_FROM;
    const list: MailTransport[] = [];
    if (saved.apiKey && saved.provider && saved.fromEmail) {
      const from = `${saved.fromName?.trim() || brandName()} <${saved.fromEmail}>`;
      const base = { apiKey: saved.apiKey, from, source: 'settings' as const };
      if (saved.provider === 'brevo') list.push({ kind: 'brevo', ...base });
      if (saved.provider === 'resend') list.push({ kind: 'resend', account, ...base });
      if (saved.provider === 'smtp' && saved.host) {
        const port = saved.port ?? 587;
        list.push({
          kind: 'smtp',
          host: saved.host,
          port,
          secure: port === 465,
          user: saved.user || saved.fromEmail,
          pass: saved.apiKey,
          from,
          source: 'settings',
        });
      }
    }
    // Brevo exige un expéditeur vérifié : sans `MAIL_FROM`, la clé seule ne sert à rien.
    if (env.BREVO_API_KEY && envFrom) {
      list.push({ kind: 'brevo', apiKey: env.BREVO_API_KEY, from: envFrom, source: 'env' });
    }
    const resend: MailTransport | null = env.RESEND_API_KEY
      ? {
          kind: 'resend',
          apiKey: env.RESEND_API_KEY,
          from: env.RESEND_FROM ?? env.MAIL_FROM ?? `${brandName()} <onboarding@resend.dev>`,
          account,
          source: 'env',
        }
      : null;
    // Le bac à sable de Resend ne sert que son titulaire : il passe en dernier.
    const sandbox = resend !== null && isSandbox(resend.from);
    if (resend && !sandbox) list.push(resend);
    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
      const port = Number(env.SMTP_PORT ?? 587);
      list.push({
        kind: 'smtp',
        host: env.SMTP_HOST,
        port,
        secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: envFrom ?? env.SMTP_USER,
        source: 'env',
      });
    }
    if (resend && sandbox) list.push(resend);
    return list;
  }

  /** Configuration d'envoi complète : fournisseurs, réponse, équipe, pied de message. */
  async mailConfig(): Promise<MailConfig> {
    const [stored, site] = await Promise.all([
      this.readDoc(),
      this.readMeta<{ email: string; supportEmail: string; phone: string; address: string }>(
        'site',
      ),
    ]);
    const saved = stored.email ?? {};
    const contact = site.supportEmail || site.email || null;
    return {
      transports: this.transports(saved),
      replyTo: saved.replyTo || contact,
      teamTo: saved.teamEmail || contact || process.env.SUPPORT_EMAIL || null,
      contact: { email: contact, phone: site.phone || null, address: site.address || null },
    };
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

  /**
   * Passerelle de paiement enregistrée, ou `null` si la base n'a pas répondu :
   * l'appelant garde alors ses clés au lieu de croire qu'elles ont disparu.
   */
  async paymentConfig(): Promise<StoredPayment | null> {
    if (!this.firestore.ready) return {};
    try {
      const snapshot = await this.db.collection(COLLECTIONS.meta).doc(DOC).get();
      return ((snapshot.exists ? snapshot.data() : {}) as Stored).payment ?? {};
    } catch {
      return null;
    }
  }

  /** Enregistre la passerelle ; fusion profonde, les autres clés ne bougent pas. */
  async savePayment(payment: StoredPayment): Promise<void> {
    if (!this.firestore.ready) {
      throw new BadRequestException(
        'Base de données indisponible : la passerelle ne peut pas être enregistrée pour le moment.',
      );
    }
    await this.db.collection(COLLECTIONS.meta).doc(DOC).set({ payment }, { merge: true });
  }

  /** État affiché dans Réglages — **aucun secret** ne sort d'ici. */
  async readStatus(): Promise<IntegrationsStatus> {
    const stored = await this.readDoc();
    const sms = stored.sms ?? {};
    const env = this.envSms();
    const active = credentialsOf(sms) ?? credentialsOf(env);
    const mail = stored.email ?? {};
    const transport = this.transports(mail)[0];
    return {
      email: {
        configured: Boolean(transport),
        provider: transport?.kind ?? null,
        source: transport?.source ?? null,
        from: transport?.from ?? null,
        sandbox: Boolean(transport && isSandbox(transport.from)),
        saved: {
          provider: mail.provider ?? null,
          apiKeySet: Boolean(mail.apiKey),
          host: mail.host ?? '',
          port: mail.port ?? null,
          user: mail.user ?? '',
          fromName: mail.fromName ?? '',
          fromEmail: mail.fromEmail ?? '',
          replyTo: mail.replyTo ?? '',
          teamEmail: mail.teamEmail ?? '',
        },
      },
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

    if (dto.email) {
      const { apiKey, disconnect, ...fields } = dto.email;
      const previous = stored.email ?? {};
      const changed = fields.provider !== undefined && fields.provider !== previous.provider;
      const merged: StoredMail = { ...previous };
      for (const [key, value] of Object.entries(fields)) {
        if (value === undefined) continue;
        Object.assign(merged, { [key]: typeof value === 'string' ? value.trim() : value });
      }
      // Fusion à l'écriture : une clé retirée s'écrit vide, elle ne s'omet pas.
      merged.apiKey = disconnect ? '' : apiKey?.trim() || (changed ? '' : (previous.apiKey ?? ''));
      if (!disconnect && merged.provider && (!merged.apiKey || !merged.fromEmail)) {
        throw new BadRequestException(
          'Pour envoyer des e-mails, indiquez la clé d’API et l’adresse d’expéditeur validée chez le fournisseur.',
        );
      }
      if (!disconnect && merged.provider === 'smtp' && !merged.host) {
        throw new BadRequestException('Indiquez le serveur SMTP de votre hébergeur.');
      }
      stored.email = merged;
    }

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

function isSandbox(from: string): boolean {
  return emailAddress(from).endsWith('@resend.dev');
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}
