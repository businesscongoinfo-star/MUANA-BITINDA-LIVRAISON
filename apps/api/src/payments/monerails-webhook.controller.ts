import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { MonerailsService, settledCheckout, settledStatus } from './monerails.service.js';
import { PayoutsService } from './payouts.service.js';
import { ShopService } from '../shop/shop.service.js';
import { OrderStatusQueryDto } from '../shop/shop.dto.js';

type MonerailEvent = {
  id?: string;
  type?: string;
  data?: { object?: { id?: string; client_reference?: string | null } };
};

/**
 * Webhook MonéRails : la signature est vérifiée sur le corps brut (quand le
 * secret est configuré), puis le statut est **relu via l'API** avant d'être
 * appliqué — le payload ne fait que donner la référence à recontrôler.
 *
 * Répond vite (200) une fois le statut appliqué ; si l'API MonéRails est
 * momentanément injoignable, répond 503 pour que MonéRails rejoue l'événement.
 */
@Controller('payments')
export class MonerailsWebhookController {
  constructor(
    private readonly monerails: MonerailsService,
    private readonly shop: ShopService,
    private readonly payouts: PayoutsService,
  ) {}

  @Post('monerails/webhook')
  async webhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Body() _event: MonerailEvent,
  ) {
    if (!this.monerails.configured) {
      throw new BadRequestException('Passerelle non configurée.');
    }
    const raw = request.rawBody;
    const signature = request.headers['monerail-signature'];
    // Sans secret : on n'a rien à vérifier — le statut est de toute façon
    // relu auprès de l'API avec notre clé (source de vérité unique).
    if (this.monerails.webhookSecret) {
      const ok = this.monerails.verifySignature(
        raw ?? JSON.stringify(_event ?? {}),
        Array.isArray(signature) ? signature[0] : signature,
      );
      if (!ok) throw new BadRequestException('Signature invalide.');
    }

    const event = (raw ? (JSON.parse(raw.toString('utf8')) as MonerailEvent) : _event) ?? {};
    if (event.type?.startsWith('payout.')) {
      const payoutId = event.data?.object?.id;
      if (payoutId) {
        try {
          await this.payouts.applyWebhook(payoutId);
        } catch {
          throw new ServiceUnavailableException('Décaissement illisible, nouvelle tentative.');
        }
      }
      return { received: true };
    }
    if (event.type?.startsWith('checkout.session.')) {
      const sessionId = event.data?.object?.id;
      if (!sessionId) return { received: true };
      const session = await this.monerails.getCheckout(sessionId).catch(() => {
        throw new ServiceUnavailableException('Paiement illisible, nouvelle tentative.');
      });
      const settled = settledCheckout(session.status);
      if (settled) {
        await this.shop.applyPaymentOutcome(session.clientReference ?? '', sessionId, settled);
      }
      return { received: true };
    }
    if (!event.type?.startsWith('collection.')) return { received: true };

    const collectionId = event.data?.object?.id;
    if (!collectionId) return { received: true };

    let outcome;
    try {
      outcome = await this.monerails.getCollection(collectionId);
    } catch (error) {
      // MonéRails rejoue tant qu'on ne répond pas 2xx.
      throw new ServiceUnavailableException(
        `Statut illisible, nouvelle tentative : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const status = settledStatus(outcome.status);
    if (status) {
      await this.shop.applyPaymentOutcome(
        outcome.clientReference ?? event.data?.object?.client_reference ?? '',
        collectionId,
        status,
      );
    }
    return { received: true };
  }

  /**
   * Le client qui vient de valider le push interroge l'état de sa commande
   * (référence + téléphone, rien d'autre n'est révélé).
   */
  @Get('order-status')
  orderStatus(@Query() query: OrderStatusQueryDto) {
    return this.shop.orderPaymentStatus(query.reference, query.phone);
  }
}
