import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
import { AgenciesService } from './agencies.service.js';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import {
  canManageStaff,
  SUPER_ADMIN_ONLY,
  SuperAdminGuard,
} from '../firebase/super-admin.js';
import type { AgencyActor } from './agencies.service.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';
import { NominateManagerDto } from './agency-manager.dto.js';

const actorOf = (
  request: AuthenticatedRequest,
): AgencyActor & { memberId: string | null; fullName?: string | null } => ({
  role: request.user?.role ?? null,
  memberId: request.user?.memberId ?? null,
  fullName: request.user?.fullName ?? request.user?.name ?? null,
  agencyId: request.user?.agencyId ?? null,
  countries: request.user?.countries ?? [],
  adminCountry: request.user?.adminCountry ?? null,
});

@Controller('agencies')
export class AgenciesController {
  constructor(
    private readonly agencies: AgenciesService,
    private readonly firestore: FirestoreService,
  ) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  async create(@Body() dto: CreateAgencyDto, @Req() request: AuthenticatedRequest) {
    // Ouvrir un dépôt ne donne pas le droit d'embaucher : le compte du
    // responsable suit la même règle que l'écran Équipe.
    if (dto.admin && !(await canManageStaff(request.user, this.firestore))) {
      throw new ForbiddenException(SUPER_ADMIN_ONLY);
    }
    return this.agencies.create(dto);
  }

  @Get()
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findAll(
    @Query() query: ListAgenciesQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.findAll(query, actorOf(request));
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findOne(@Param('id') id: string) {
    return this.agencies.findOne(id);
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  update(@Param('id') id: string, @Body() dto: UpdateAgencyDto) {
    return this.agencies.update(id, dto);
  }

  /**
   * Nomme le responsable du dépôt, ou retire cette fonction.
   *
   * Une agence ouverte sans responsable restait une coquille : personne pour y
   * enregistrer un colis ni suivre son activité, et aucun moyen de la
   * compléter ensuite. On peut désormais y rattacher un agent déjà enregistré,
   * ou y nommer une nouvelle personne.
   */
  @Post(':id/manager')
  @UseGuards(FirebaseAuthGuard, SuperAdminGuard)
  nominateManager(
    @Param('id') id: string,
    @Body() dto: NominateManagerDto,
  ) {
    return this.agencies.nominateManager(id, dto);
  }

  /**
   * Supprime une agence : elle quitte le réseau, son historique reste.
   *
   * L'auteur est transmis pour que la suppression soit tracée : sur une
   * agence effacée, la trace est la seule chose qui reste à consulter.
   */
  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.agencies.remove(id, actorOf(request));
  }
}
