import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { ClientAuthGuard } from '../client-accounts/client-auth.guard.js';
import { SiteService } from '../site/site.service.js';
import { SupportService } from './support.service.js';
import { AssistantService } from './assistant.service.js';
import { PublicSupportService } from './public-support.service.js';
import {
  CreatePublicTicketDto,
  PublicAssistantQueryDto,
  StaffPublicReplyDto,
} from './public-support.dto.js';
import {
  CreateSupportThreadDto,
  ReplySupportThreadDto,
  StaffReplyDto,
} from './support.dto.js';
import { FeatureGate } from '../common/features.js';

/** Question posée à l'assistant depuis l'espace client. */
class AskAssistantDto {
  @IsString()
  @MaxLength(2000)
  question!: string;
}

class ListThreadsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @Type(() => Boolean)
  claim?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

/**
 * Support côté **client**.
 *
 * Toutes les routes exigent une session client et sont bornées par `uid` dans
 * le service : un identifiant deviné répond 404, jamais le contenu d'un autre
 * client.
 */
@Controller('client/support')
@UseGuards(ClientAuthGuard)
export class ClientSupportController {
  constructor(
    private readonly support: SupportService,
    private readonly assistant: AssistantService,
  ) {}

  @Get('threads')
  list(@Req() request: AuthenticatedRequest) {
    return this.support
      .listOwn(request.user!.uid)
      .then((data) => ({ data }));
  }

  @Post('threads')
  @UseGuards(FeatureGate('support'))
  open(
    @Body() dto: CreateSupportThreadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    return this.support.open(user.uid, user.email, dto);
  }

  @Get('threads/:id')
  read(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.support.own(request.user!.uid, id);
  }

  @Post('threads/:id/messages')
  reply(
    @Param('id') id: string,
    @Body() dto: ReplySupportThreadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.support.replyFromClient(request.user!.uid, id, dto);
  }

  /**
   * Assistant : répond à partir des colis et réglages du client.
   *
   * Le message de l'assistant est **enregistré dans le fil** quand un
   * `threadId` est fourni : le client garde la trace de ce qui lui a été
   * répondu, et un agent peut reprendre la conversation sans redemander le
   * contexte.
   */
  @Post('assistant')
  @UseGuards(FeatureGate('assistant'))
  async ask(
    @Body() dto: AskAssistantDto,
    @Query('threadId') threadId: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    const answer = await this.assistant.answer(user.uid, user.email, dto.question);
    if (threadId) {
      await this.support
        .appendAssistant(user.uid, threadId, answer.answer)
        .catch(() => null);
    }
    return answer;
  }
}

/**
 * Support côté **équipe**.
 *
 * `support.manage` est la permission existante du module support (elle
 * protégeait déjà la mise à jour des incidents) : la réutiliser évite de
 * créer un droit que personne ne pourrait attribuer.
 */
@Controller('support')
@UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
export class StaffSupportController {
  constructor(private readonly support: SupportService) {}

  @Get('threads')
  list(@Query() query: ListThreadsQueryDto) {
    return this.support.listForStaff({
      status: query.status,
      search: query.search,
      claim: query.claim,
    });
  }

  @Get('threads/:id')
  read(@Param('id') id: string) {
    return this.support.forStaff(id);
  }

  @Post('threads/:id/messages')
  reply(
    @Param('id') id: string,
    @Body() dto: StaffReplyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.support.replyFromStaff(id, dto, {
      memberId: request.user?.memberId,
      fullName: request.user?.fullName,
    });
  }

  @Patch('threads/:id/resolve')
  resolve(
    @Param('id') id: string,
    @Body() dto: { resolution?: string },
  ) {
    return this.support.resolve(id, dto?.resolution ?? '');
  }
}

/**
 * Support **public**, sans compte.
 *
 * Deux besoins réels du site vitrine :
 *  - un visiteur veut une réponse tout de suite (assistant), sans créer de
 *    compte pour poser une question ;
 *  - si la réponse ne suffit pas, il ouvre un ticket et reçoit une référence.
 *
 * L'assistant ne lit **aucune** donnée client : uniquement les questions
 * publiées, les réglages et le réseau d'agences. Le suivi d'un colis reste sur
 * la page `/suivi`, qui exige le numéro et les quatre derniers chiffres du
 * téléphone.
 *
 * Ces routes sont soumises à la limitation de débit globale
 * (`common/rate-limit.interceptor.ts`) : la création de tickets y est bornée
 * comme les demandes de devis, pour ne pas servir de boîte aux lettres
 * ouverte au spam.
 */
@Controller('public/support')
export class PublicSupportController {
  constructor(
    private readonly support: PublicSupportService,
    private readonly site: SiteService,
  ) {}

  /** Question à l'assistant public (réponse immédiate, sans compte). */
  @Post('assistant')
  @UseGuards(FeatureGate('assistant'))
  @HttpCode(HttpStatus.OK)
  async assistant(@Body() dto: PublicAssistantQueryDto) {
    return this.support.answer(dto.question);
  }

  /**
   * Ouverture d'un ticket.
   *
   * Le nom, l'e-mail et le téléphone sont ceux saisis par le visiteur. Rien
   * n'est rattaché à un compte existant : le ticket vit dans sa propre
   * collection (voir `PublicSupportService`).
   */
  @Post('tickets')
  @UseGuards(FeatureGate('support'))
  @HttpCode(HttpStatus.CREATED)
  async open(@Body() dto: CreatePublicTicketDto) {
    return this.support.open(dto);
  }

  /** Dispositions publiées (horaires, bureaux), utiles au panneau d'aide. */
  @Get('contact')
  async contact() {
    const site = await this.site.read();
    return {
      sites: site.contacts.map((contact) => ({
        label: contact.label,
        phone: contact.phone,
        whatsapp: contact.whatsapp,
        hours: contact.hours || site.hours,
      })),
      email: site.email,
      hours: site.hours,
    };
  }
}

/**
 * Tickets publics côté équipe (permission `support.manage`).
 *
 * Distincts des conversations de l'espace client : ils sont ouverts par des
 * visiteurs sans compte et se répondent par e-mail.
 */
@Controller('support/public-tickets')
@UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
export class StaffPublicSupportController {
  constructor(private readonly support: PublicSupportService) {}

  @Get()
  list(@Query() query: ListThreadsQueryDto) {
    return this.support.listForStaff({
      status: query.status,
      search: query.search,
    });
  }

  @Post(':id/messages')
  reply(
    @Param('id') id: string,
    @Body() dto: StaffPublicReplyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.support.replyFromStaff(id, dto, {
      fullName: request.user?.fullName,
    });
  }
}
