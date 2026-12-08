import { Injectable, Logger } from '@nestjs/common';

/**
 * Transport WhatsApp Business (API Cloud de Meta).
 *
 * Le jeton n'existe **que** dans cet objet, construit côté serveur à partir de
 * `WHATSAPP_TOKEN` : il n'est jamais renvoyé par une route, jamais journalisé,
 * jamais inclus dans une erreur remontée au navigateur.
 *
 * Trois résultats possibles, et ils ne se confondent pas :
 *  - `accepted`  : Meta a accepté le message et renvoie un identifiant
 *    (`wamid`). Cela ne prouve **pas** que le téléphone du client a sonné ;
 *    seuls les webhooks `delivered`/`read` le diront (point 7 du cahier des
 *    charges).
 *  - `failed`    : refus explicite (numéro invalide, fenêtre de 24 h fermée,
 *    modèle non approuvé, quota). Le message d'erreur de Meta est conservé.
 *  - `skipped`   : aucun transport configuré. On ne prétend jamais « envoyé ».
 */

const GRAPH = 'https://graph.facebook.com';

export type WhatsappSendOutcome =
  | {
      status: 'accepted';
      provider: 'meta';
      /** Identifiant du message (wamid) : clé de rapprochement du webhook. */
      providerMessageId: string;
      providerStatus: string;
      response: Record<string, unknown> | null;
    }
  | {
      status: 'failed';
      provider: 'meta' | 'aucun';
      error: string;
      /** Code d'erreur Meta (`131047` = fenêtre de 24 h fermée, etc.). */
      errorCode?: number | null;
    }
  | { status: 'skipped'; provider: 'aucun'; error: string };

export type WhatsappMessagePayload =
  /** Modèle approuvé : obligatoire pour un message non sollicité. */
  | {
      kind: 'template';
      to: string;
      templateName: string;
      language: string;
      /** Variables `{{1}}…{{n}}`, dans l'ordre. */
      parameters: string[];
    }
  /** Texte libre : uniquement dans la fenêtre de 24 h ouverte par le client. */
  | { kind: 'text'; to: string; body: string };

/** Erreurs Meta traduites en phrases utiles au guichet. */
const ERROR_HINTS: Record<number, string> = {
  131026: 'Le numéro n’a pas WhatsApp ou la fenêtre de 24 h est fermée.',
  131047:
    'Fenêtre de 24 h fermée : le client doit écrire en premier, ou utilisez un modèle approuvé.',
  131051: 'Type de message non pris en charge par le compte WhatsApp Business.',
  132000:
    'Modèle non approuvé ou variables différentes de celles validées par Meta.',
  132001: 'Modèle introuvable pour cette langue.',
  132005: 'Modèle traduit incomplet côté Meta.',
  133010:
    'Numéro professionnel non enregistré sur la plateforme WhatsApp Business.',
  131031: 'Compte WhatsApp Business restreint par Meta.',
  190: 'Jeton WhatsApp invalide ou expiré (voir WHATSAPP_TOKEN côté serveur).',
  100: 'Paramètre invalide (identifiant de numéro, modèle ou destinataire).',
};

@Injectable()
export class WhatsappClient {
  private readonly logger = new Logger('WhatsappClient');

  /** RACINE de l'API Graph. Surchargeable **uniquement** pour les tests. */
  private get graph(): string {
    return process.env.WHATSAPP_GRAPH_URL ?? GRAPH;
  }

  /** Version de l'API Graph ; Meta impose une montée de version régulière. */
  private get version(): string {
    return process.env.WHATSAPP_API_VERSION ?? 'v21.0';
  }

  get token(): string | null {
    return process.env.WHATSAPP_TOKEN ?? null;
  }

  /** Le transport est branché quand jeton + identifiant de numéro existent. */
  configured(phoneNumberId: string | null): boolean {
    return Boolean(this.token && phoneNumberId);
  }

  /**
   * Envoie un message.
   *
   * `phoneNumberId` vient des réglages (base) ou de l'environnement : il est
   * passé explicitement pour qu'un test puisse l'isoler sans variable globale.
   */
  async send(
    payload: WhatsappMessagePayload,
    phoneNumberId: string | null,
  ): Promise<WhatsappSendOutcome> {
    if (!this.configured(phoneNumberId)) {
      this.logger.log(
        `[whatsapp:dry-run] → ${payload.to} (${payload.kind}) : transport non configuré.`,
      );
      return {
        status: 'skipped',
        provider: 'aucun',
        error:
          'WhatsApp Business n’est pas configuré sur le serveur (WHATSAPP_TOKEN / numéro expéditeur).',
      };
    }

    const body =
      payload.kind === 'template'
        ? {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: payload.to,
            type: 'template',
            template: {
              name: payload.templateName,
              language: { code: payload.language },
              components: payload.parameters.length
                ? [
                    {
                      type: 'body',
                      parameters: payload.parameters.map((text) => ({
                        type: 'text',
                        // Une variable vide fait refuser le message par Meta.
                        text: text.trim() === '' ? '—' : text.slice(0, 1024),
                      })),
                    },
                  ]
                : [],
            },
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: payload.to,
            type: 'text',
            text: { preview_url: true, body: payload.body },
          };

    try {
      const response = await fetch(
        `${this.graph}/${this.version}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        },
      );

      const raw = await response.text();
      let parsed: Record<string, any> | null = null;
      try {
        parsed = raw ? (JSON.parse(raw) as Record<string, any>) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        const error = parsed?.error ?? {};
        const code = typeof error.code === 'number' ? error.code : null;
        const message =
          error.error_data?.details ??
          error.message ??
          `Meta a répondu ${response.status}`;
        const hint = code !== null ? ERROR_HINTS[code] : undefined;
        return {
          status: 'failed',
          provider: 'meta',
          error: hint ? `${message} — ${hint}` : String(message).slice(0, 400),
          errorCode: code,
        };
      }

      const providerMessageId =
        parsed?.messages?.[0]?.id ?? parsed?.message_id ?? null;

      if (!providerMessageId) {
        // Accepté sans identifiant : on ne peut pas suivre la distribution,
        // mais le message est bien parti. On le dit tel quel.
        return {
          status: 'failed',
          provider: 'meta',
          error:
            'Meta a accepté la requête sans renvoyer d’identifiant de message.',
        };
      }

      return {
        status: 'accepted',
        provider: 'meta',
        providerMessageId,
        providerStatus: parsed?.messages?.[0]?.message_status ?? 'accepted',
        response: parsed,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `WhatsApp vers ${payload.to} : échec réseau (${detail})`,
      );
      return {
        status: 'failed',
        provider: 'meta',
        error: `Réseau : ${detail}`,
      };
    }
  }

  /**
   * Marque un message comme lu.
   *
   * Purement courtois côté WhatsApp (deux coches bleues chez le client), mais
   * cela évite aussi que Meta considère le compte comme inactif.
   */
  async markRead(
    providerMessageId: string,
    phoneNumberId: string | null,
  ): Promise<void> {
    if (!this.configured(phoneNumberId)) return;
    try {
      await fetch(`${this.graph}/${this.version}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          status: 'read',
          message_id: providerMessageId,
        }),
      });
    } catch {
      // Jamais bloquant : l'accusé de lecture est un confort.
    }
  }

  /** Gabarits disponibles sur le compte (diagnostic des réglages). */
  async listTemplates(
    businessAccountId: string | null,
  ): Promise<{
    ok: boolean;
    templates: Record<string, any>[];
    error?: string;
  }> {
    if (!this.token || !businessAccountId) {
      return {
        ok: false,
        templates: [],
        error: 'Compte WhatsApp Business ou jeton non configuré.',
      };
    }
    try {
      const response = await fetch(
        `${this.graph}/${this.version}/${businessAccountId}/message_templates?limit=100&fields=name,status,language,category,components`,
        { headers: { authorization: `Bearer ${this.token}` } },
      );
      const parsed = (await response.json().catch(() => null)) as Record<
        string,
        any
      > | null;
      if (!response.ok) {
        return {
          ok: false,
          templates: [],
          error: String(
            parsed?.error?.message ?? `Meta a répondu ${response.status}`,
          ),
        };
      }
      return {
        ok: true,
        templates: (parsed?.data ?? []) as Record<string, any>[],
      };
    } catch (error) {
      return {
        ok: false,
        templates: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
