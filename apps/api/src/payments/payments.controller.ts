import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { QuoteQueryDto, UpdateFxDto } from './fx.dto.js';
import { FxService } from './fx.service.js';
import { MonerailsService } from './monerails.service.js';

/**
 * Méthodes de paiement disponibles, publiques : le front affiche le choix
 * Mobile Money seulement si une clé est configurée sur le serveur.
 */
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly monerails: MonerailsService,
    private readonly fx: FxService,
  ) {}

  @Get('methods')
  async methods() {
    const monerails = this.monerails.methods();
    return {
      monerails: {
        ...monerails,
        ...(monerails.configured ? await this.fx.offer() : { countries: [], convertible: [] }),
      },
    };
  }

  /** Montant converti, frais compris. Indicatif : la commande le recalcule. */
  @Get('quote')
  quote(@Query() query: QuoteQueryDto) {
    return this.fx.quote(query.cents, query.currency, query.country);
  }
}

/** Taux et frais : ils fixent ce que paient tous les pays, donc au siège. */
@Controller('payments/fx')
@UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
export class FxAdminController {
  constructor(private readonly fx: FxService) {}

  private assertHeadOffice(request: AuthenticatedRequest) {
    if (request.user?.role === 'COUNTRY_ADMIN') {
      throw new ForbiddenException('Les taux et les frais sont réservés à la direction financière.');
    }
  }

  @Get()
  read(@Req() request: AuthenticatedRequest) {
    this.assertHeadOffice(request);
    return this.fx.read();
  }

  @Patch()
  update(@Req() request: AuthenticatedRequest, @Body() dto: UpdateFxDto) {
    this.assertHeadOffice(request);
    return this.fx.update(dto, request.user?.email ?? request.user?.uid ?? 'inconnu');
  }

  @Post('refresh')
  refresh(@Req() request: AuthenticatedRequest) {
    this.assertHeadOffice(request);
    return this.fx.refreshRates();
  }
}
