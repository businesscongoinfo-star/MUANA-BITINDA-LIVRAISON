import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { Role } from '../common/enums.js';
import { ALL_PERMISSIONS, effectivePermissions } from '../common/permissions.js';

/**
 * Profil du compte connecté.
 *
 * Sert au front pour afficher le nom, le rôle, les pays de travail et les
 * permissions effectives (rôle + extras), sans dupliquer la logique.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: FirebaseAuthService) {}

  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async me(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    const member = await this.auth.findMember(user.uid);

    const role = (member?.role ?? Role.AGENT) as Role;
    const extras = member?.permissions ?? [];

    return {
      uid: user.uid,
      email: user.email ?? member?.email ?? null,
      fullName: member?.fullName ?? user.name ?? null,
      role,
      countries: member?.countries ?? [],
      permissions: extras,
      effectivePermissions: effectivePermissions(role, extras),
      isActive: member?.isActive ?? true,
      memberId: member?.id ?? null,
      availablePermissions: ALL_PERMISSIONS,
    };
  }
}
