import { Controller, Delete, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../firebase/auth.guard.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { ClientAuthGuard } from './client-auth.guard.js';

/** Le client supprime son propre compte, après avoir redonné son mot de passe. */
@Controller('client/me')
@UseGuards(ClientAuthGuard)
export class AccountDeletionController {
  constructor(private readonly deletion: AccountDeletionService) {}

  @Delete()
  remove(@Req() request: AuthenticatedRequest) {
    return this.deletion.deleteOwn(request.user!);
  }
}
