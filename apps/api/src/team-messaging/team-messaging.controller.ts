import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { TeamMessagingService } from './team-messaging.service.js';
import {
  CreateInternalThreadDto,
  ListColleaguesQueryDto,
  ReplyInternalThreadDto,
} from './team-messaging.dto.js';

/**
 * Messagerie interne du personnel.
 *
 * **Toute session de personnel suffit** : c'est le principe même de l'outil.
 * Un agent peut écrire à un autre agent, à son responsable ou à un autre
 * bureau sans dépendre d'une permission accordée par quelqu'un d'autre.
 *
 * Chaque route est bornée par l'appelant authentifié : la lecture vérifie la
 * participation, l'écriture signe avec l'auteur réel. Un compte désactivé est
 * déjà refusé en amont par `FirebaseAuthGuard`.
 */
@Controller('team/messages')
@UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
export class TeamMessagingController {
  constructor(private readonly messaging: TeamMessagingService) {}

  /** Annuaire des collègues joignables (nom, rôle, agence uniquement). */
  @Get('colleagues')
  colleagues(
    @Query() query: ListColleaguesQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.messaging
      .colleagues({ memberId: request.user?.memberId ?? null }, query)
      .then((data) => ({ data }));
  }

  /**
   * Conversations de l'appelant, total non lu, et son propre identifiant.
   *
   * `me` évite au navigateur de deviner qui il est pour distinguer ses
   * messages : l'identité vient du jeton, comme partout ailleurs.
   */
  @Get('threads')
  async threads(@Req() request: AuthenticatedRequest) {
    const actor = { memberId: request.user?.memberId ?? null };
    const [data, unread] = await Promise.all([
      this.messaging.listMine(actor),
      this.messaging.unreadCount(actor),
    ]);
    return { data, unread, me: actor.memberId };
  }

  /** Nombre de conversations avec du neuf (pastille du menu). */
  @Get('unread')
  async unread(@Req() request: AuthenticatedRequest) {
    return {
      unread: await this.messaging.unreadCount({
        memberId: request.user?.memberId ?? null,
      }),
    };
  }

  @Get('threads/:id')
  read(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.messaging.read(id, {
      memberId: request.user?.memberId ?? null,
    });
  }

  @Post('threads')
  open(
    @Body() dto: CreateInternalThreadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user;
    return this.messaging.open(
      {
        memberId: user?.memberId ?? null,
        fullName: user?.fullName ?? user?.name ?? null,
        agencyId: user?.agencyId ?? null,
      },
      dto,
    );
  }

  @Post('threads/:id/messages')
  reply(
    @Param('id') id: string,
    @Body() dto: ReplyInternalThreadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user;
    return this.messaging.reply(
      id,
      {
        memberId: user?.memberId ?? null,
        fullName: user?.fullName ?? user?.name ?? null,
      },
      dto.message,
    );
  }

  @Patch('threads/:id/read')
  markRead(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.messaging.markRead(id, {
      memberId: request.user?.memberId ?? null,
    });
  }

  @Delete('threads/:id')
  leave(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.messaging.leave(id, {
      memberId: request.user?.memberId ?? null,
    });
  }
}
