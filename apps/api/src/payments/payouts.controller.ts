import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { ShopVendorService } from '../shop/shop-vendor.service.js';
import {
  CreatePayoutDto,
  RefusePayoutDto,
  RequestPayoutDto,
  SettlePayoutDto,
} from './payouts.dto.js';
import { PayoutsService } from './payouts.service.js';

const actorOf = (request: AuthenticatedRequest) =>
  request.user?.email ?? request.user?.uid ?? 'inconnu';

/** Solde et retraits du vendeur : le propriétaire seul, jamais son équipe. */
@Controller('shop/vendor/wallet')
@UseGuards(FirebaseAuthGuard)
export class VendorWalletController {
  constructor(
    private readonly payouts: PayoutsService,
    private readonly vendors: ShopVendorService,
  ) {}

  private async shopOf(request: AuthenticatedRequest) {
    const vendor = await this.vendors.findByOwner(request.user!.uid);
    if (!vendor) {
      throw new ForbiddenException('Seul le propriétaire de la boutique gère les retraits.');
    }
    return vendor;
  }

  @Get()
  async wallet(@Req() request: AuthenticatedRequest) {
    return this.payouts.wallet((await this.shopOf(request)).id);
  }

  @Post('payouts')
  async request(@Req() request: AuthenticatedRequest, @Body() dto: RequestPayoutDto) {
    return this.payouts.request(await this.shopOf(request), actorOf(request), dto);
  }
}

/**
 * Décaissements : l'argent quitte le compte de l'entreprise.
 *
 * `finance.manage` ne suffit pas à un administrateur pays : le solde MonéRails
 * est commun à tout le réseau.
 */
@Controller('shop/payouts')
@UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
export class PayoutsAdminController {
  constructor(private readonly payouts: PayoutsService) {}

  private assertHeadOffice(request: AuthenticatedRequest) {
    if (request.user?.role === 'COUNTRY_ADMIN') {
      throw new ForbiddenException('Les décaissements sont réservés à la direction financière.');
    }
  }

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    this.assertHeadOffice(request);
    return this.payouts.list();
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreatePayoutDto) {
    this.assertHeadOffice(request);
    return this.payouts.createDirect(actorOf(request), dto);
  }

  @Post(':id/send')
  send(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.assertHeadOffice(request);
    return this.payouts.send(id, actorOf(request));
  }

  @Post(':id/check')
  check(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.assertHeadOffice(request);
    return this.payouts.check(id);
  }

  @Post(':id/settle')
  settle(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: SettlePayoutDto,
  ) {
    this.assertHeadOffice(request);
    return this.payouts.settle(id, actorOf(request), dto.reference);
  }

  @Post(':id/refuse')
  refuse(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: RefusePayoutDto,
  ) {
    this.assertHeadOffice(request);
    return this.payouts.refuse(id, actorOf(request), dto.note);
  }
}
