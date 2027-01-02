import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { QuotesService } from './quotes.service.js';
import {
  CreateQuoteDto,
  ListQuotesQueryDto,
  UpdateQuoteDto,
} from './quote.dto.js';
import { FeatureGate } from '../common/features.js';

/**
 * Demandes de devis.
 *
 * `POST /api/quotes` est **public** (un visiteur n'a pas de compte) mais
 * limité en débit par l'intercepteur global. La lecture et le suivi sont
 * réservés à l'équipe : une demande contient un nom, un téléphone et une
 * adresse, donc aucune fuite possible côté visiteur.
 */
@Controller('quotes')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Post()
  @UseGuards(FeatureGate('quotes'))
  create(@Body() dto: CreateQuoteDto) {
    return this.quotes.create(dto);
  }

  @Get()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
  list(@Query() query: ListQuotesQueryDto) {
    return this.quotes.list(query);
  }

  @Get('stats')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
  stats() {
    return this.quotes.stats();
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
  get(@Param('id') id: string) {
    return this.quotes.get(id);
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
  update(@Param('id') id: string, @Body() dto: UpdateQuoteDto) {
    return this.quotes.update(id, dto);
  }
}
