import {
  Body,
  Controller,
  Get,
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
import { SupportService } from './support.service.js';
import { AssistantService } from './assistant.service.js';
import {
  CreateSupportThreadDto,
  ReplySupportThreadDto,
  StaffReplyDto,
} from './support.dto.js';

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
