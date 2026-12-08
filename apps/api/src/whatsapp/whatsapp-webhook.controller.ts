import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { WhatsappService } from './whatsapp.service.js';

/**
 * Webhook Meta (point 6 du cahier des charges).
 *
 * Deux choses s'y jouent, et elles sont différentes :
 *  1. **statuts** : `sent`, `delivered`, `read`, `failed`. C'est la seule
 *     source qui autorise l'application à écrire « distribué » — accepter un
 *     message n'est pas le livrer.
 *  2. **messages entrants** : c'est par là que le client répond « STOP » (il ne
 *     veut plus de WhatsApp) ou « START » (il en veut de nouveau), et by là
 *     aussi que s'ouvre la fenêtre de 24 h autorisant un texte libre.
 *
 * La route est **publique** (Meta ne porte pas de jeton Firebase) mais signée :
 * sans `X-Hub-Signature-256` valide, la requête est refusée. Sans
 * `WHATSAPP_APP_SECRET` configuré, tout webhook est refusé en production : il
 * vaut mieux ne pas recevoir d'accusé que d'accepter un faux « distribué ».
 */
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  private readonly logger = new Logger('WhatsappWebhook');

  constructor(private readonly whatsapp: WhatsappService) {}

  /** Vérification exigée par Meta à l'enregistrement du webhook. */
  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN;
    if (mode !== 'subscribe') {
      throw new BadRequestException('Mode de vérification inattendu.');
    }
    if (!expected) {
      throw new ForbiddenException(
        'WHATSAPP_VERIFY_TOKEN n’est pas configuré sur le serveur.',
      );
    }
    if (token !== expected) {
      throw new ForbiddenException('Jeton de vérification incorrect.');
    }
    // Meta attend le défi renvoyé tel quel, en texte brut.
    return challenge;
  }

  /** Statuts de distribution et messages entrants. */
  @Post()
  @HttpCode(200)
  async receive(
    @Body() body: Record<string, any>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    this.assertSignature(signature, request);

    const results: Record<string, unknown>[] = [];
    const entries = Array.isArray(body?.entry) ? body.entry : [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value ?? {};
        const metadataPhoneId: string | null =
          value?.metadata?.phone_number_id ?? null;

        // Statuts : double coche grise (distribué), bleue (lu), échec.
        for (const status of Array.isArray(value?.statuses)
          ? value.statuses
          : []) {
          const providerMessageId: string | null = status?.id ?? null;
          if (!providerMessageId) continue;
          const errorMessage =
            status?.errors?.[0]?.error_data?.details ??
            status?.errors?.[0]?.title ??
            null;

          const updated = await this.whatsapp.applyProviderStatus({
            providerMessageId,
            status: String(status?.status ?? ''),
            error: errorMessage,
            timestamp: status?.timestamp
              ? new Date(Number(status.timestamp) * 1000)
              : null,
          });
          results.push({
            kind: 'status',
            providerMessageId,
            status: status?.status ?? null,
            matched: Boolean(updated),
            phoneNumberId: metadataPhoneId,
          });
        }

        // Messages entrants : consentement et ouverture de la fenêtre de 24 h.
        for (const message of Array.isArray(value?.messages)
          ? value.messages
          : []) {
          const text =
            message?.text?.body ??
            message?.button?.text ??
            message?.interactive?.button_reply?.title ??
            null;

          const handled = await this.whatsapp.applyInbound({
            from: String(message?.from ?? ''),
            text,
            providerMessageId: message?.id ?? null,
            at: message?.timestamp
              ? new Date(Number(message.timestamp) * 1000)
              : null,
          });
          results.push({ kind: 'inbound', ...handled });
        }
      }
    }

    return { received: true, results };
  }

  /**
   * Vérifie la signature `X-Hub-Signature-256`.
   *
   * Meta signe le **corps brut** avec le secret d'application (HMAC-SHA256).
   * On compare en temps constant : une comparaison naïve laisserait fuiter le
   * secret octet par octet.
   */
  private assertSignature(
    signature: string | undefined,
    request: RawBodyRequest<Request>,
  ): void {
    const secret = process.env.WHATSAPP_APP_SECRET;

    if (!secret) {
      // En test et en démonstration, l'absence de secret est tolérée : la route
      // reste utilisable sans compte Meta. En production, on refuse.
      if (process.env.NODE_ENV === 'production') {
        throw new ForbiddenException(
          'WHATSAPP_APP_SECRET n’est pas configuré : webhook refusé.',
        );
      }
      this.logger.warn(
        'Webhook WhatsApp reçu sans WHATSAPP_APP_SECRET (mode non production).',
      );
      return;
    }

    if (!signature?.startsWith('sha256=')) {
      throw new ForbiddenException('Signature WhatsApp manquante.');
    }

    const raw = request.rawBody;
    if (!raw) {
      // Sans corps brut, la signature ne peut pas être recalculée : refus.
      throw new ForbiddenException(
        'Corps brut indisponible : signature non vérifiable.',
      );
    }

    const expected = createHmac('sha256', secret).update(raw).digest('hex');
    const received = signature.slice('sha256='.length);

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(received, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Signature WhatsApp invalide.');
    }
  }
}
