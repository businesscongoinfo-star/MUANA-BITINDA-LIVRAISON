import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';

/**
 * Historique des modifications — réservé aux administrateurs et responsables.
 *
 * Le contenu révèle les corrections internes (prix, statuts) : il ne doit pas
 * être lisible par un livreur.
 */
@Controller('audit')
@UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query('search') search?: string, @Query('limit') limit?: string) {
    return this.audit.list({
      search,
      limit: limit ? Number.parseInt(limit, 10) || undefined : undefined,
    });
  }
}
