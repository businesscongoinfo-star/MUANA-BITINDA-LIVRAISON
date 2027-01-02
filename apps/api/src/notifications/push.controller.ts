import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ClientAuthGuard } from '../client-accounts/client-auth.guard.js';
import type { AuthenticatedRequest } from '../firebase/auth.guard.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { PushService } from './push.service.js';
import { accountReadyAlert } from './push-texts.js';

class PushKeysDto {
  @IsString()
  @MaxLength(120)
  p256dh!: string;

  @IsString()
  @MaxLength(40)
  auth!: string;
}

export class SubscriptionDto {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}

class SubscribeDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => SubscriptionDto)
  subscription!: SubscriptionDto;

  @IsOptional()
  @IsIn(['fr', 'en', 'pt'])
  locale?: string;
}

class FollowDto extends SubscribeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  trackingNumber!: string;
}

class RotateDto {
  @IsString()
  @MaxLength(1000)
  previous!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => SubscriptionDto)
  subscription!: SubscriptionDto;
}

class EndpointDto {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;
}

class FollowedDto extends EndpointDto {
  @IsString()
  @MaxLength(40)
  trackingNumber!: string;
}

/**
 * Qui active les alertes. Un membre de l'équipe qui n'a pas encore donné son
 * code de sécurité n'a pas de rôle ici : il n'est alors qu'un client.
 */
function ownerOf(request: AuthenticatedRequest) {
  const { uid, role, memberId } = request.user!;
  const member = role && memberId ? memberId : null;
  return {
    uid,
    memberId: member,
    confirmation: accountReadyAlert(member ? '/admin' : '/compte/espace'),
  };
}

/**
 * Alertes sur téléphone.
 *
 * Suivre un colis est ouvert à tous, comme la page de suivi. Recevoir les
 * nouvelles d'un compte demande d'y être connecté.
 */
@Controller('push')
export class PushController {
  constructor(
    private readonly push: PushService,
    private readonly shipments: ShipmentsService,
  ) {}

  @Get('key')
  async key() {
    return { key: await this.push.publicKey() };
  }

  @Post('parcel')
  @HttpCode(200)
  async follow(@Body() dto: FollowDto) {
    // Un numéro inconnu répond 404, exactement comme la page de suivi.
    const { trackingNumber } = await this.shipments.track(dto.trackingNumber);
    return this.push.follow(dto.subscription, dto.locale, trackingNumber);
  }

  @Post('parcel/status')
  @HttpCode(200)
  async followed(@Body() dto: FollowedDto) {
    return {
      active: await this.push.follows(dto.endpoint, dto.trackingNumber),
    };
  }

  @Post('parcel/remove')
  @HttpCode(200)
  unfollow(@Body() dto: FollowedDto) {
    return this.push.unfollow(dto.endpoint, dto.trackingNumber);
  }

  @Post('rotate')
  @HttpCode(200)
  rotate(@Body() dto: RotateDto) {
    return this.push.rotate(dto.previous, dto.subscription);
  }

  @Post('account')
  @HttpCode(200)
  @UseGuards(ClientAuthGuard)
  link(@Req() request: AuthenticatedRequest, @Body() dto: SubscribeDto) {
    const { confirmation, ...owner } = ownerOf(request);
    return this.push.linkAccount(
      dto.subscription,
      dto.locale,
      owner,
      confirmation,
    );
  }

  @Post('account/status')
  @HttpCode(200)
  @UseGuards(ClientAuthGuard)
  async linked(@Req() request: AuthenticatedRequest, @Body() dto: EndpointDto) {
    return {
      active: await this.push.linkedTo(dto.endpoint, request.user!.uid),
    };
  }

  /** Sans connexion : la déconnexion doit couper les alertes même session expirée. */
  @Post('account/remove')
  @HttpCode(200)
  unlink(@Body() dto: EndpointDto) {
    return this.push.unlinkAccount(dto.endpoint);
  }

  @Post('test')
  @HttpCode(200)
  @UseGuards(ClientAuthGuard)
  test(@Req() request: AuthenticatedRequest, @Body() dto: EndpointDto) {
    const { uid, confirmation } = ownerOf(request);
    return this.push.test(dto.endpoint, uid, confirmation);
  }
}
