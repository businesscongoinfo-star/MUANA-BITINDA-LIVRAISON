import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { NotificationsService } from './notifications.service.js';
import { MailerService } from './mailer.service.js';
import { SmsService } from './sms.service.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';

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
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
  ) {}

  @Get('status')
  @UseGuards(FirebaseAuthGuard)
  status() {
    return {
      email: {
        configured: this.mailer.configured,
        provider: process.env.SMTP_HOST ? 'smtp' : process.env.RESEND_API_KEY ? 'resend' : null,
        from: this.mailer.from,
        enabledByDefault: process.env.NOTIFY_EMAIL !== '0',
      },
      sms: {
        configured: this.sms.configured,
        provider: this.sms.configured ? 'twilio' : null,
        enabledByDefault: process.env.NOTIFY_SMS === '1',
      },
    };
  }

  /** Journal des notifications d'une expédition. */
  @Get('shipments/:id')
  @UseGuards(FirebaseAuthGuard)
  history(@Param('id') id: string) {
    return this.notifications.history(id);
  }

  /** Renvoi manuel au client (e-mail, SMS ou les deux). */
  @Post('shipments/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  resend(@Param('id') id: string, @Body() dto: ResendDto) {
    return this.notifications.resend(id, dto.channel);
  }
}
