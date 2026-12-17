/**
 * Rôles qui ouvrent la gestion financière (`finance.manage`).
 *
 * Partagés entre la page (lecture) et les actions serveur (saisie) : le
 * même périmètre des deux côtés, une seule source de vérité.
 */
export const FINANCE_ROLES: ReadonlySet<string> = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "COUNTRY_ADMIN",
  "FINANCE_MANAGER",
]);
