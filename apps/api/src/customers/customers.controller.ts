import {
  Body,
  Req,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CustomersService } from './customers.service.js';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import type { CustomerActor } from './customers.service.js';
import { CreateCustomerDto, ListCustomersQueryDto, UpdateCustomerDto } from './customer.dto.js';
import { MergeCustomersDto } from './customer-merge.dto.js';

/** Périmètre transmis au service (rôle, agence, pays administré). */
const actorOf = (request: AuthenticatedRequest): CustomerActor => ({
  role: request.user?.role ?? null,
  memberId: request.user?.memberId ?? null,
  agencyId: request.user?.agencyId ?? null,
  countries: request.user?.countries ?? [],
  adminCountry: request.user?.adminCountry ?? null,
});

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  create(@Body() dto: CreateCustomerDto) {
    return this.customers.create(dto);
  }

  /**
   * Met à jour une fiche client.
   *
   * Les expéditions portent une copie du nom et du téléphone au moment du
   * dépôt : quand l'e-mail ou le nom change, on propose de les reporter sur les
   * colis liés (`syncShipments`, vrai par défaut) pour que les notifications
   * partent vers la bonne adresse.
   */
  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @Query('syncShipments') syncShipments?: string,
  ) {
    return this.customers.update(id, dto, syncShipments !== 'false');
  }

  /**
   * Liste des clients — bornée au périmètre de l'appelant.
   *
   * Le filtrage se fait dans le service, avant pagination : un agent de
   * Brazzaville ne reçoit pas le carnet d'adresses de Kinshasa.
   */
  @Get()
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findAll(
    @Query() query: ListCustomersQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.customers.findAll(query, actorOf(request));
  }

  /**
   * Fiches en double, regroupées par numéro de téléphone.
   *
   * Déclarée **avant** `:id`, sinon NestJS prendrait « duplicates » pour un
   * identifiant de client.
   */
  @Get('duplicates')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  duplicates() {
    return this.customers.duplicates();
  }

  /**
   * Fusionne des fiches en double dans celle qui porte l'historique.
   *
   * Les colis des fiches absorbées sont réaffectés, jamais supprimés : le suivi
   * et les reçus continuent de nommer le client.
   */
  @Post('merge')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  merge(@Body() dto: MergeCustomersDto) {
    return this.customers.mergeDuplicates(dto.keepId, dto.mergeIds);
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findOne(@Param('id') id: string) {
    return this.customers.findOne(id);
  }

  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.customers.remove(id);
  }
}
