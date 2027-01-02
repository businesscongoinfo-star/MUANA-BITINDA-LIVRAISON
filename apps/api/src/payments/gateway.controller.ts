import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { FirebaseAuthGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { canManageStaff } from '../firebase/super-admin.js';
import { IntegrationsService } from '../site/integrations.service.js';
import { isMonerailsKey, MonerailsService } from './monerails.service.js';

export class GatewayDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  /** Vide : la clé enregistrée est conservée. Jamais renvoyée. */
  @IsOptional() @IsString() @MaxLength(300) apiKey?: string;
  @IsOptional() @IsString() @MaxLength(300) webhookSecret?: string;
  /** Efface les deux clés saisies à l'écran. */
  @IsOptional() @IsBoolean() disconnect?: boolean;
}

/**
 * Changer cette clé, c'est changer le compte qui encaisse : un administrateur
 * ordinaire ne peut pas détourner les paiements, seul le super administrateur
 * y touche.
 */
@Injectable()
class GatewayGuard implements CanActivate {
  constructor(private readonly firestore: FirestoreService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!(await canManageStaff(user, this.firestore))) {
      throw new ForbiddenException(
        'Seul un super administrateur peut régler la passerelle de paiement.',
      );
    }
    return true;
  }
}

/** Passerelle de paiement, réglée depuis l'espace administrateur. */
@Controller('payments/gateway')
@UseGuards(FirebaseAuthGuard, GatewayGuard)
export class GatewayController {
  constructor(
    private readonly monerails: MonerailsService,
    private readonly integrations: IntegrationsService,
  ) {}

  @Get()
  read() {
    return this.monerails.gatewayStatus();
  }

  @Patch()
  async update(@Body() dto: GatewayDto) {
    const apiKey = dto.apiKey?.trim() ?? '';
    const webhookSecret = dto.webhookSecret?.trim() ?? '';
    if (apiKey) {
      if (!isMonerailsKey(apiKey)) {
        throw new BadRequestException(
          'Cette clé n’est pas une clé MonéRails : elle commence par mr_live_ ou mr_test_.',
        );
      }
      if ((await this.monerails.checkKey(apiKey)) === 'refused') {
        throw new BadRequestException(
          'MonéRails refuse cette clé. Copiez-la à nouveau depuis votre tableau de bord MonéRails.',
        );
      }
    }
    await this.integrations.savePayment({
      ...(dto.enabled === undefined ? {} : { enabled: dto.enabled }),
      ...(apiKey ? { apiKey } : {}),
      // Une nouvelle clé sans secret : l'ancien secret refuserait ses webhooks.
      ...(webhookSecret || apiKey ? { webhookSecret } : {}),
      ...(dto.disconnect ? { apiKey: '', webhookSecret: '' } : {}),
    });
    await this.monerails.refresh();
    return this.monerails.gatewayStatus();
  }

  /** Vérifie la clé en service et lit le solde ; rien n'est facturé. */
  @Post('test')
  async test() {
    if (!this.monerails.configured) {
      throw new BadRequestException('Enregistrez d’abord votre clé MonéRails.');
    }
    const result = await this.monerails.checkKey(this.monerails.key);
    return { result, balance: result === 'ok' ? await this.monerails.balance() : null };
  }
}
