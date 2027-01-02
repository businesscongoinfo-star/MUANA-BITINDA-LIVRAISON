import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { NotificationsService } from './notifications.service.js';
import { MailerService } from './mailer.service.js';
import { SmsService } from './sms.service.js';
import { IntegrationsService } from '../site/integrations.service.js';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard } from '../firebase/auth.guard.js';
import { brandName } from '../common/brand.js';

class TestEmailDto {
  /** Adresse qui doit recevoir le message de vérification. */
  @IsEmail()
  to!: string;
}

class ResendDto {
  /** `email`, `sms` ou `both`. */
  @IsIn(['email', 'sms', 'both'])
  channel!: 'email' | 'sms' | 'both';
}

/**
 * Notifications client.
 *
 * `GET /api/notifications/status` indique, sans secret, si les transports sont
 * branchés : l'interface peut ainsi prévenir l'agent avant qu'il compte sur un
 * envoi qui n'aurait pas lieu.
 */
class TestSmsDto {
  @IsString()
  @MinLength(6)
  @MaxLength(24)
  to!: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
    private readonly integrations: IntegrationsService,
  ) {}

  @Get('status')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async status() {
    // État SMS complet : case cochée dans Réglages + transport (clés saisies
    // dans l'interface ou variables d'environnement).
    const [sms, { email }] = await Promise.all([this.sms.status(), this.integrations.readStatus()]);
    return {
      email: {
        configured: email.configured,
        provider: email.provider,
        from: email.from ?? '',
        sandbox: email.sandbox,
        enabledByDefault: process.env.NOTIFY_EMAIL !== '0',
      },
      sms: {
        configured: sms.configured,
        provider: sms.provider,
        enabledByDefault: sms.enabled,
      },
    };
  }

  /**
   * Envoi réel d'un message de test (Réglages → « Tester l'envoi »).
   *
   * Réservé aux administrateurs : renvoie le diagnostic du fournisseur
   * (domaine non vérifié, clé refusée…) au lieu d'un succès trompeur.
   */
  @Post('test')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  async test(@Body() dto: TestEmailDto) {
    const email = dto.to.trim();
    if (!email) throw new BadRequestException('Adresse e-mail requise.');

    return { to: email, ...(await this.mailer.sendTest(email)) };
  }

  /** Journal des e-mails de toute la plateforme, sans leur contenu. */
  @Get('mails')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  mails() {
    return this.mailer.journal();
  }

  /** Relance tout de suite les e-mails en attente. */
  @Post('mails/flush')
  @HttpCode(200)
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  flushMails() {
    return this.mailer.flush({ force: true });
  }

  @Post('mails/:id/resend')
  @HttpCode(200)
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  resendMail(@Param('id') id: string) {
    return this.mailer.resend(id);
  }

  /** SMS de test : le diagnostic du fournisseur, tel quel. */
  @Post('test-sms')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  async testSms(@Body() dto: TestSmsDto) {
    const result = await this.sms.send(
      dto.to,
      `${brandName()} : ce SMS confirme que les notifications fonctionnent.`,
    );
    return { to: this.sms.normalize(dto.to) ?? dto.to, ...result };
  }

  /** Journal des notifications d'une expédition. */
  @Get('shipments/:id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  history(@Param('id') id: string) {
    return this.notifications.history(id);
  }

  /** Renvoi manuel au client (e-mail, SMS ou les deux). */
  @Post('shipments/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  resend(@Param('id') id: string, @Body() dto: ResendDto) {
    return this.notifications.resend(id, dto.channel);
  }

  /**
   * Webhook Resend : ce que deviennent réellement les e-mails.
   *
   * « Envoyé » ne veut pas dire « reçu ». Resend pousse ici `email.delivered`,
   * `email.opened`, `email.bounced`, `email.complained`… : c'est la seule
   * source qui autorise l'application à écrire « distribué ».
   *
   * Route **publique** (Resend n'a pas de jeton Firebase) mais signée
   * Svix (`svix-id`, `svix-timestamp`, `svix-signature`) avec
   * `RESEND_WEBHOOK_SECRET`. Sans secret configuré, la route refuse en
   * production : mieux vaut ne pas recevoir d'accusé que d'accepter un faux
   * « distribué ».
   */
  @Post('resend/webhook')
  @HttpCode(200)
  resendWebhook(
    @Body() body: Record<string, any>,
    @Headers('svix-id') svixId: string | undefined,
    @Headers('svix-timestamp') svixTimestamp: string | undefined,
    @Headers('svix-signature') svixSignature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    return this.notifications.applyProviderEvent(
      { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
      request.rawBody,
      body,
    );
  }
}
