import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '../common/enums.js';
import {
  isDemoIdentity,
  type AuthenticatedRequest,
  type RequestUser,
} from './auth.guard.js';
import { COLLECTIONS } from './firestore.helpers.js';
import { FirestoreService } from './firestore.service.js';

/** Message unique : le même refus partout où l'on touche aux comptes. */
export const SUPER_ADMIN_ONLY =
  'Seul un super administrateur peut ajouter un membre du personnel ou modifier ses droits.';

/**
 * Vrai si un super administrateur **en état de se connecter** existe.
 *
 * Une fiche de démonstration, une fiche sans compte ou une fiche suspendue ne
 * compte pas : elle fermerait la porte à tout le monde.
 */
export async function superAdminExists(
  firestore: FirestoreService,
): Promise<boolean> {
  // Sans base, le jeu de démonstration contient son super administrateur.
  if (!firestore.ready) return true;

  const snapshot = await firestore.client
    .collection(COLLECTIONS.users)
    .where('role', '==', Role.SUPER_ADMIN)
    .get();
  return snapshot.docs.some(
    (doc) =>
      Boolean(doc.get('uid')) &&
      doc.get('isActive') !== false &&
      !isDemoIdentity(doc.get('email')),
  );
}

/**
 * Qui peut ajouter du personnel et distribuer les droits ?
 *
 * Le super administrateur, et lui seul. Exception de mise en route : tant
 * qu'aucun super administrateur n'a été nommé, l'administrateur général en
 * tient lieu. Sans elle, une entreprise dont le premier compte est `ADMIN` ne
 * pourrait plus nommer personne — pas même son super administrateur.
 */
export async function canManageStaff(
  user: RequestUser | undefined,
  firestore: FirestoreService,
): Promise<boolean> {
  if (!user || user.external) return false;
  if (user.role === Role.SUPER_ADMIN) return true;
  return user.role === Role.ADMIN && !(await superAdminExists(firestore));
}

/** Réserve une route au super administrateur. À placer après `FirebaseAuthGuard`. */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  constructor(private readonly firestore: FirestoreService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!(await canManageStaff(user, this.firestore))) {
      throw new ForbiddenException(SUPER_ADMIN_ONLY);
    }
    return true;
  }
}
