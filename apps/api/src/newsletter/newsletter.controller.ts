import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { NewsletterService } from './newsletter.service.js';
import {
  AnnounceDto,
  ConfirmDto,
  NewsletterDto,
  NewsletterTestDto,
  SubscribeDto,
} from './newsletter.dto.js';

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

  /** Le message réel, envoyé à une seule adresse. */
  @Post('test')
  @HttpCode(200)
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  test(@Body() { to, ...dto }: NewsletterTestDto) {
    return this.newsletter.sendTest(dto, to);
  }

  @Get('campaigns')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  campaigns() {
    return this.newsletter.campaigns();
  }

  @Patch('campaigns/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  announce(@Param('id') id: string, @Body() dto: AnnounceDto) {
    return this.newsletter.setAnnounce(id, dto.announce);
  }

  @Delete('campaigns/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  removeCampaign(@Param('id') id: string) {
    return this.newsletter.removeCampaign(id);
  }

  /** Inscription d'un visiteur : rien ne part avant qu'il ait confirmé. */
  @Post('subscribe')
  @HttpCode(200)
  subscribe(@Body() dto: SubscribeDto) {
    return this.newsletter.subscribe(dto.email);
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(@Body() dto: ConfirmDto) {
    return this.newsletter.confirm(dto.id, dto.code);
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
