import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { NewsletterService } from './newsletter.service.js';
import { NewsletterDto } from './newsletter.dto.js';

@Controller('newsletter')
export class NewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  /** Aperçu de l'audience (jamais d'envoi). */
  @Get('audience')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  async audience(@Query('ids') ids?: string) {
    return this.newsletter.audience(
      ids ? ids.split(',').map((id) => id.trim()).filter(Boolean) : undefined,
    );
  }

  /** Relecture du message avant envoi. */
  @Post('preview')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  preview(@Body() dto: NewsletterDto) {
    return this.newsletter.preview(dto);
  }

  /** Envoi (simulation si `send` est absent). */
  @Post('send')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  send(@Body() dto: NewsletterDto) {
    return this.newsletter.send(dto);
  }

  /**
   * Dernière annonce publiée : affichée sur le site aux utilisateurs
   * connectés. Publique — le contenu est une communication, pas une donnée.
   */
  @Get('announcement')
  announcement() {
    return this.newsletter.announcement();
  }

  /** Désinscription : lien public, aucune authentification (RGPD). */
  @Get('desinscription')
  unsubscribe(
    @Query('client') client?: string,
    @Query('campagne') campagne?: string,
  ) {
    return this.newsletter.unsubscribe(client ?? '', campagne ?? '');
  }
}
