import { Controller, Get } from '@nestjs/common';
import { MonerailsService } from './monerails.service.js';

/**
 * Méthodes de paiement disponibles, publiques : le front affiche le choix
 * Mobile Money seulement si une clé est configurée sur le serveur.
 */
@Controller('payments')
export class PaymentsController {
  constructor(private readonly monerails: MonerailsService) {}

  @Get('methods')
  methods() {
    return { monerails: this.monerails.methods() };
  }
}
