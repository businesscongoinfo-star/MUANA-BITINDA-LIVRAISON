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
} from '@nestjs/common';
import { AgenciesService } from './agencies.service.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

@Controller('agencies')
export class AgenciesController {
  constructor(private readonly agencies: AgenciesService) {}

  @Post()
  create(@Body() dto: CreateAgencyDto) {
    return this.agencies.create(dto);
  }

  @Get()
  findAll(@Query() query: ListAgenciesQueryDto) {
    return this.agencies.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.agencies.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAgencyDto) {
    return this.agencies.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.agencies.remove(id);
  }
}
