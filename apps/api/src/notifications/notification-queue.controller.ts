import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { NotificationQueueService } from './notification-queue.service.js';
import { EVENT_LABELS } from './event-templates.js';
import { ListQueueQueryDto, RunQueueDto } from '../shipments/interoffice.dto.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { shipmentActorOf } from '../shipments/actor.js';

class TestQueueDto {
  /** Numéro de suivi servant au message de vérification. */
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  trackingNumber!: string;

  /** Événement à simuler (`READY_FOR_PICKUP`…). */
  @IsString()
  @MaxLength(40)
  event!: string;
}

/**
 * Supervision de la file d'envoi.
 *
 * Le worker qui « rattrape » les échecs est déclenché par le cron Vercel via
 * `POST /notifications/queue/run` : aucune tâche ne dépend donc du navigateur
 * d'un employé (exigence du point 12 du cahier des charges).
 */
@Controller('notifications/queue')
export class NotificationQueueController {
  constructor(
    private readonly queue: NotificationQueueService,
    private readonly shipments: ShipmentsService,
  ) {}

  /** Vue de la file : statuts, tentatives, dernier message d'erreur. */
  @Get()
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async list(
    @Query() query: ListQueueQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    // La file mélange les messages de tous les bureaux : on la borne aux colis
    // que l'appelant a le droit de voir (même règle que la liste des
    // expéditions, donc le service de son agence).
    return this.queue.list({
      ...query,
      scope: await this.shipments.visibleIds(shipmentActorOf(request)),
    });
  }

  /** Gabarits disponibles (l'interface propose une liste fermée). */
  @Get('events')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  events() {
    return Object.entries(EVENT_LABELS).map(([value, label]) => ({ value, label }));
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findOne(@Param('id') id: string) {
    return this.queue.findOne(id);
  }

  /** Traite les messages échus (cron Vercel, ou bouton « Lancer la file »). */
  @Post('run')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  run(@Body() dto: RunQueueDto) {
    return this.queue.run({
      limit: dto.limit ?? 20,
      channel: dto.channel === 'both' ? undefined : dto.channel,
    });
  }

  /** Relance immédiate d'un message en échec. */
  @Post(':id/retry')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  retry(@Param('id') id: string) {
    return this.queue.retry(id);
  }

  /**
   * Vérification de bout en bout : met un message de test en file pour un
   * colis réel et renvoie le résultat de l'envoi. C'est ce bouton que le
   * superviseur utilise après avoir branché Resend ou Twilio.
   */
  @Post('test')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  test(@Body() dto: TestQueueDto) {
    return this.queue.testMessage(dto.trackingNumber, dto.event);
  }
}
