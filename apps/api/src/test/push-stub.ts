import { createECDH, randomBytes } from 'node:crypto';
import type { PushSubscription, RequestOptions } from 'web-push';
import { PushService } from '../notifications/push.service.js';

export type SentPush = {
  endpoint: string;
  payload: Record<string, string>;
  options: RequestOptions;
};

/** Le service réel, avec le réseau remplacé par un carnet. */
export class RecordedPush extends PushService {
  sent: SentPush[] = [];
  /** Réponse du service d'envoi, par adresse. */
  refusals = new Map<string, number>();

  protected override async transport(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<unknown> {
    const statusCode = this.refusals.get(subscription.endpoint);
    if (statusCode) throw Object.assign(new Error('refus'), { statusCode });
    this.sent.push({
      endpoint: subscription.endpoint,
      payload: JSON.parse(payload),
      options,
    });
    return {};
  }

  take() {
    return this.sent.splice(0);
  }
}

/** Un navigateur abonné, avec ses vraies clés. */
export function phone(name: string) {
  const ecdh = createECDH('prime256v1');
  const secret = randomBytes(16);
  const subscription: PushSubscription = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: {
      p256dh: ecdh.generateKeys().toString('base64url'),
      auth: secret.toString('base64url'),
    },
  };
  return { ecdh, secret, subscription };
}
