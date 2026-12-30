import { Injectable, Logger } from '@nestjs/common';
import { toE164 } from '../common/phone-e164.js';
import { IntegrationsService, type SmsCredentials } from '../site/integrations.service.js';

export type SmsResult = {
  status: 'sent' | 'skipped' | 'failed';
  provider: string;
  error?: string;
};

const TIMEOUT_MS = 15_000;

/**
 * Envoi de SMS.
 *
 * Trois fournisseurs, choisis **depuis l'écran Réglages** : Twilio, Africa's
 * Talking et Brevo. Les variables `TWILIO_*` servent de repli. Sans aucun, le
 * message est seulement journalisé (`[sms:dry-run]`) : l'enregistrement d'un
 * colis reste possible.
 *
 * Un numéro saisi en local (« 06 123 45 67 ») reçoit l'indicatif
 * `SMS_DEFAULT_COUNTRY_CODE` (par défaut `242`, Congo-Brazzaville).
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SmsService');

  constructor(private readonly integrations: IntegrationsService) {}

  /** État pour l'écran Réglages : activation, fournisseur, transport prêt. */
  async status(): Promise<{
    enabled: boolean;
    provider: string | null;
    configured: boolean;
  }> {
    const { enabled, provider, configured } = (await this.integrations.readStatus()).sms;
    return { enabled, provider, configured };
  }

  normalize(raw: string | null | undefined): string | null {
    return toE164(raw, process.env.SMS_DEFAULT_COUNTRY_CODE);
  }

  /** Envoie un SMS ; renvoie le résultat au lieu de lever une exception. */
  async send(to: string, body: string): Promise<SmsResult> {
    // Clés saisies dans Réglages d'abord, variables d'environnement ensuite.
    const credentials = await this.integrations.smsCredentials();
    const provider = credentials?.provider ?? 'aucun';
    const number = this.normalize(to);
    if (!number) {
      return { status: 'failed', provider, error: 'Numéro de téléphone inexploitable.' };
    }
    const text = plainSms(body);
    if (!credentials) {
      this.logger.log(`[sms:dry-run] → ${number} · ${text}`);
      return { status: 'skipped', provider };
    }
    try {
      const error = await SENDERS[credentials.provider](credentials, number, text);
      if (!error) return { status: 'sent', provider };
      this.logger.warn(`SMS vers ${number} refusé par ${provider} : ${error}`);
      return { status: 'failed', provider, error };
    } catch (error) {
      return {
        status: 'failed',
        provider,
        error: error instanceof Error ? error.message : 'Réseau indisponible.',
      };
    }
  }
}

type Sender = (credentials: SmsCredentials, to: string, text: string) => Promise<string | null>;

/** Chaque fournisseur rend `null` si le SMS est accepté, sinon la raison. */
const SENDERS: Record<SmsCredentials['provider'], Sender> = {
  twilio: async ({ accountSid, authToken, from }, to, text) => {
    const response = await post(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      },
      new URLSearchParams({ To: to, From: from, Body: text }),
    );
    return response.ok ? null : ((response.body.message as string) ?? response.fallback);
  },

  africastalking: async ({ accountSid, authToken, from }, to, text) => {
    const params = new URLSearchParams({ username: accountSid, to, message: text });
    if (from) params.set('from', from);
    const response = await post(
      'https://api.africastalking.com/version1/messaging',
      { apiKey: authToken, accept: 'application/json' },
      params,
    );
    if (!response.ok) return response.fallback;
    // Le serveur répond 201 même quand le numéro est refusé : c'est le
    // destinataire qui porte le vrai statut (100 à 102 = accepté).
    const data = response.body.SMSMessageData as
      | { Message?: string; Recipients?: { statusCode?: number; status?: string }[] }
      | undefined;
    const recipient = data?.Recipients?.[0];
    const code = Number(recipient?.statusCode);
    return code >= 100 && code <= 102
      ? null
      : (recipient?.status ?? data?.Message ?? response.fallback);
  },

  brevo: async ({ authToken, from }, to, text) => {
    const response = await post(
      'https://api.brevo.com/v3/transactionalSMS/send',
      { 'api-key': authToken, 'content-type': 'application/json', accept: 'application/json' },
      JSON.stringify({ sender: from, recipient: to.slice(1), content: text, type: 'transactional' }),
    );
    return response.ok ? null : ((response.body.message as string) ?? response.fallback);
  },
};

async function post(url: string, headers: Record<string, string>, body: URLSearchParams | string) {
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return {
    ok: response.ok,
    body: ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>,
    fallback: `Le fournisseur a répondu ${response.status}.`,
  };
}

/**
 * Écrit le message dans l'alphabet SMS de base.
 *
 * Un seul « → » ou « ê » fait passer tout le message en Unicode : 70 caractères
 * par SMS au lieu de 160, donc deux à trois fois le prix.
 */
export function plainSms(text: string): string {
  return text
    .replace(/→/g, '>')
    .replace(/[—–]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/«\s*|\s*»|[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[^\x00-\x7Féèàùì£§ÉÆæøØåÅäöüñÄÖÜÑß¿¡]/g, (char) =>
      char.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    );
}
