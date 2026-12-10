import type { AuthenticatedRequest } from '../firebase/auth.guard.js';
import type { ShipmentActor } from './shipments.service.js';

/**
 * Identité de l'appelant, telle que vérifiée par `FirebaseAuthGuard`.
 *
 * Le rôle, l'agence et les pays viennent de la **fiche en base**, chargée par
 * le garde : aucun paramètre de requête ne peut élargir le périmètre. C'est ce
 * qui garantit qu'un agent ne peut pas demander « les colis de Chine » en
 * changeant l'URL.
 */
export function shipmentActorOf(request: AuthenticatedRequest): ShipmentActor {
  const user = request.user;
  return {
    role: user?.role ?? null,
    memberId: user?.memberId ?? null,
    agencyId: user?.agencyId ?? null,
    countries: user?.countries ?? [],
    adminCountry: user?.adminCountry ?? null,
    fullName: user?.fullName ?? user?.name ?? null,
  };
}
