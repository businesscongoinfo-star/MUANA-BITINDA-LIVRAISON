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
  UseGuards,
} from '@nestjs/common';
import { AgenciesService } from './agencies.service.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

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
  findAll(@Query() query: ListAgenciesQueryDto) {
    return this.agencies.findAll(query);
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
