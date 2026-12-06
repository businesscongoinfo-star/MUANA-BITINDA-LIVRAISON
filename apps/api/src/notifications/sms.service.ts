import { Injectable, Logger } from '@nestjs/common';

/**
 * Envoi de SMS.
 *
 * Transport : **Twilio** (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
 * `TWILIO_SMS_FROM`). Sans configuration, le message est seulement journalisé
 * (`[sms:dry-run]`) : l'enregistrement d'un colis reste possible en local.
 *
 * Les numéros sont normalisés en E.164. Un numéro saisi en local
 * (« 06 123 45 67 » ou « 061234567 ») reçoit l'indicatif configuré par
 * `SMS_DEFAULT_COUNTRY_CODE` (par défaut `242`, Congo-Brazzaville).
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SmsService');

  get configured(): boolean {
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_SMS_FROM,
    );
  }

  /** Numéro au format international (`+242061234567`), ou `null` si invalide. */
  normalize(raw: string | null | undefined): string | null {
    if (!raw) return null;

    const trimmed = raw.trim();
    const digits = trimmed.replace(/[^\d+]/g, '');

    if (digits.startsWith('+')) {
      const clean = `+${digits.slice(1).replace(/\D/g, '')}`;
      return clean.length >= 9 ? clean : null;
    }

    const onlyDigits = digits.replace(/\D/g, '');
    if (onlyDigits.length < 6) return null;

    const code = (process.env.SMS_DEFAULT_COUNTRY_CODE ?? '242').replace(/\D/g, '');
    // « 061234567 » → on retire le zéro initial avant d'ajouter l'indicatif.
    const local = onlyDigits.replace(/^0+/, '');
    return `+${code}${local}`;
  }

  /** Envoie un SMS ; renvoie le résultat au lieu de lever une exception. */
  async send(
    to: string,
    body: string,
  ): Promise<{ status: 'sent' | 'skipped' | 'failed'; provider: string; error?: string }> {
    const number = this.normalize(to);
    if (!number) {
      return {
        status: 'failed',
        provider: process.env.TWILIO_ACCOUNT_SID ? 'twilio' : 'aucun',
        error: 'Numéro de téléphone inexploitable.',
      };
    }

    if (!this.configured) {
      this.logger.log(`[sms:dry-run] → ${number} · ${body}`);
      return { status: 'skipped', provider: 'aucun' };
    }

    try {
      const sid = process.env.TWILIO_ACCOUNT_SID!;
      const token = process.env.TWILIO_AUTH_TOKEN!;
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            To: number,
            From: process.env.TWILIO_SMS_FROM!,
            Body: body,
          }),
        },
      );

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Twilio ${response.status} : ${detail.slice(0, 200)}`);
      }

      return { status: 'sent', provider: 'twilio' };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`SMS vers ${number} refusé : ${detail}`);
      return { status: 'failed', provider: 'twilio', error: detail };
    }
  }
}
