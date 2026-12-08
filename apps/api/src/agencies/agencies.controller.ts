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
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import type { AgencyActor } from './agencies.service.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

const actorOf = (request: AuthenticatedRequest): AgencyActor => ({
  role: request.user?.role ?? null,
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
  @UseGuards(FirebaseAuthGuard)
  findAll(
    @Query() query: ListAgenciesQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.findAll(query, actorOf(request));
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard)
  findOne(@Param('id') id: string) {
    return this.agencies.findOne(id);
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  update(@Param('id') id: string, @Body() dto: UpdateAgencyDto) {
    return this.agencies.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('agencies.manage'))
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.agencies.remove(id);
  }
}
