import {
  Body,
  Controller,
  Delete,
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
import type { AgencyActor } from './agencies.service.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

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
  constructor(private readonly agencies: AgenciesService) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  create(@Body() dto: CreateAgencyDto) {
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
