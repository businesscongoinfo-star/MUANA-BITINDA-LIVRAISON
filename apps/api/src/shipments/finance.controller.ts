import { Body, Controller, Delete, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { FinanceService } from './finance.service.js';
import { CreateFinanceEntryDto, RecordPaymentDto } from './finance.dto.js';

/**
 * Saisie manuelle de la finance (page « Gestion financière ») :
 * écritures de caisse et encaissement d'un colis par numéro de suivi.
 *
 * Toutes les routes exigent `finance.manage` — le même garde-fou que la
 * synthèse (`GET /shipments/finance`).
 */
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  /** Nouvelle écriture de caisse (recette ou dépense). */
  @Post('entries')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
  createEntry(
    @Body() dto: CreateFinanceEntryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.finance.createEntry(dto, request.user!);
  }

  /** Supprime une écriture (saisie erronée). */
  @Delete('entries/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
  deleteEntry(@Param('id') id: string) {
    return this.finance.deleteEntry(id);
  }

  /** Encaissement manuel d'un colis (montant reçu). */
  @Post('payment')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
  recordPayment(
    @Body() dto: RecordPaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.finance.recordPayment(dto, request.user!);
  }
}
