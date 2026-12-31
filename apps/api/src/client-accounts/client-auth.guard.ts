import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import {
  bearerToken,
  twoFactorPending,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';

/**
 * Session **client** (et non personnel).
 *
 * `FirebaseAuthGuard` sert le personnel : il exige ou crée une fiche équipe.
 * Un client qui s'inscrit en ligne possède un compte Firebase mais aucune
 * fiche `users` ; il ne doit donc pas passer par ce garde-là.
 *
 * Ce garde-ci fait la vérification inverse : jeton Firebase valide (signature,
 * expiration, audience), et aucune exigence de rôle. Les données servies sont
 * ensuite bornées par `uid` dans `ClientAccountsService` — c'est le contrôle
 * d'accès réel : un client ne lit que ses propres dossiers.
 *
 * Un membre du personnel peut aussi utiliser l'espace client (une seule
 * personne peut être à la fois agent et expéditeur) : inutile de le refuser.
 */
@Injectable()
export class ClientAuthGuard implements CanActivate {
  constructor(private readonly auth: FirebaseAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<
      Request & { user?: AuthenticatedRequest['user'] }
    >();

    const token = bearerToken(request);
    if (!token) {
      throw new UnauthorizedException(
        'Connectez-vous à votre espace client pour consulter vos colis.',
      );
    }

    const decoded = await this.auth.verifyIdToken(token);
    if (!decoded.uid) {
      throw new UnauthorizedException('Session expirée ou jeton invalide.');
    }

    // Fiche équipe éventuelle : donne le nom affiché, jamais un droit de plus.
    const member = await this.auth.findMember(decoded.uid).catch(() => null);
    if (member && member.isActive === false) {
      throw new ForbiddenException('Ce compte a été désactivé.');
    }

    // Un membre qui n'a pas encore donné son code n'est ici qu'un client.
    const pending = member !== null && twoFactorPending(member, decoded.auth_time);

    request.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name ?? member?.fullName,
      role: pending ? null : (member?.role ?? null),
      permissions: pending ? [] : (member?.permissions ?? []),
      memberId: member?.id ?? null,
      agencyId: member?.agencyId ?? null,
      countries: member?.countries ?? [],
      adminCountry: member?.country ?? null,
      fullName: member?.fullName ?? decoded.name ?? null,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };

    return true;
  }
}
