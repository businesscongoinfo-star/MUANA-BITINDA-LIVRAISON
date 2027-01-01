import {
  Body,
  Controller,
  NotFoundException,
  Get,
  Param,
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
import { ClientAuthGuard } from './client-auth.guard.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { TransitService } from '../shipments/transit.service.js';
import { ClientAccountsService } from './client-accounts.service.js';
import {
  CreateDeliveryRequestDto,
  UpdateDeliveryRequestDto,
  UpdateOwnAccountDto,
} from './client-account.dto.js';

/**
 * Espace client.
 *
 * Toutes les routes de ce contrôleur exigent une **session Firebase** : c'est
 * ce qui remplace la recherche par numéro de téléphone, qui permettait à
 * quiconque de lire l'historique d'un client en devinant 9 chiffres.
 *
 * Le client ne voit que ses propres dossiers (résolution par `uid`), jamais
 * ceux d'un autre client, même en changeant l'identifiant dans l'URL.
 */
@Controller('client')
@UseGuards(ClientAuthGuard)
export class ClientAccountsController {
  constructor(
    private readonly accounts: ClientAccountsService,
    private readonly shipments: ShipmentsService,
    private readonly transit: TransitService,
  ) {}

  /** Fiche du client connecté (créée au besoin depuis son jeton). */
  @Get('me')
  async me(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    const account = await this.accounts.ensureAccount(user.uid, user.email);
    return { account };
  }

  /** Corrections de sa propre fiche (nom, téléphone, ville, pays). */
  @Patch('me')
  async updateMe(
    @Body() dto: UpdateOwnAccountDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    const account = await this.accounts.updateOwnAccount(
      user.uid,
      user.email,
      dto,
    );
    return { account };
  }

  /** Colis du client connecté. */
  @Get('shipments')
  async shipmentsOf(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    await this.accounts.ensureAccount(user.uid, user.email);
    const customer = await this.accounts.findByUid(user.uid, user.email);
    if (!customer) {
      throw new NotFoundException('Aucun compte client rattaché à cette session.');
    }
    return this.shipments.findAll({ customerId: customer.id, pageSize: 100 });
  }

  /** Preuve de livraison d'un colis du client connecté. */
  @Get('shipments/:id/proof')
  async proofOf(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const user = request.user!;
    const customer = await this.accounts.findByUid(user.uid, user.email);
    if (!customer) {
      throw new NotFoundException('Aucun compte client rattaché à cette session.');
    }
    return { proof: await this.transit.proofForCustomer(id, customer.id) };
  }

  /** Demandes de livraison du client connecté. */
  @Get('requests')
  async myRequests(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    await this.accounts.ensureAccount(user.uid, user.email);
    const data = await this.accounts.listOwnRequests(user.uid);
    return { data };
  }

  /** Déposer une demande de livraison. */
  @Post('requests')
  async createRequest(
    @Body() dto: CreateDeliveryRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    await this.accounts.ensureAccount(user.uid, user.email);
    const customer = await this.accounts.findByUid(user.uid, user.email);
    if (!customer) {
      throw new NotFoundException('Aucun compte client rattaché à cette session.');
    }
    return this.accounts.createRequest(customer, user.uid, dto);
  }

  /** Annuler sa propre demande tant qu'elle n'est pas acceptée. */
  @Patch('requests/:id/cancel')
  async cancel(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    const rows = await this.accounts.listOwnRequests(user.uid);
    const own = rows.find((row) => row.id === id);
    if (!own) {
      // 404 et non 403 : ne pas confirmer l'existence d'une demande d'autrui.
      throw new NotFoundException(`Demande ${id} introuvable`);
    }
    return this.accounts.updateRequest(
      id,
      { status: 'REJECTED', reply: 'Annulée par le client.' },
      { memberId: user.memberId, fullName: user.fullName },
    );
  }
}

/**
 * File d'attente des demandes côté agence.
 *
 * Réservée aux profils qui traitent les clients : un agent ne doit pas lire
 * les demandes de toutes les agences.
 */
@Controller('delivery-requests')
@UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
export class DeliveryRequestsController {
  constructor(private readonly accounts: ClientAccountsService) {}

  @Get()
  list(
    @Query() query: { status?: string; search?: string; country?: string },
  ) {
    return this.accounts.listRequests(query);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDeliveryRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accounts.updateRequest(id, dto, {
      memberId: request.user?.memberId,
      fullName: request.user?.fullName,
    });
  }
}
