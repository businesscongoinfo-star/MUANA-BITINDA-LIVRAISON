import { listTeam, type TeamMember } from "@/lib/api";
import type { ApiSession } from "@/lib/api";

/**
 * Qui travaille dans quel dépôt.
 *
 * Une agence sans agent ne peut enregistrer aucun colis, et rien ne le disait :
 * la page « Agences » affichait les responsables, pas les effectifs. Un dépôt
 * ouvert à Kinshasa pouvait donc rester sans personne derrière son comptoir
 * sans que le siège le remarque.
 *
 * Les fiches sont regroupées ici, côté serveur : la page passe déjà la liste
 * complète de l'équipe à la nomination du responsable, on ne relit pas l'API
 * une seconde fois pour la même information.
 */

export type Staff = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  /** Responsable du dépôt (« MANAGER » ou « ADMIN »). */
  isManager: boolean;
  isActive: boolean;
};

export type Staffing = Record<string, Staff[]>;

/**
 * Répartit les fiches par agence de rattachement.
 *
 * Les membres **inactifs** sont conservés : afficher un dépôt peuplé alors que
 * ses comptes sont désactivés donnerait une fausse impression d'effectif. Ils
 * sont distingués à l'affichage, pas supprimés du décompte.
 */
export function groupStaff(members: TeamMember[]): Staffing {
  return members.reduce<Staffing>((acc, member) => {
    if (!member.agencyId) return acc;
    (acc[member.agencyId] ??= []).push({
      id: member.id,
      fullName: member.fullName,
      email: member.email,
      role: member.role,
      isManager: member.role === "MANAGER" || member.role === "ADMIN",
      isActive: member.isActive,
    });
    return acc;
  }, {});
}

/** Fusionne les listes d'équipe de plusieurs pages de l'API. */
export function mergeTeam(...lists: (TeamMember[] | undefined)[]): TeamMember[] {
  const byId = new Map<string, TeamMember>();
  for (const list of lists) {
    for (const member of list ?? []) byId.set(member.id, member);
  }
  return [...byId.values()];
}

/**
 * Charge l'équipe entière, page après page.
 *
 * L'API sert cent fiches par page : au-delà de la première, les dépôts les
 * plus récents — justement ceux qu'on ouvre — n'auraient aucun effectif
 * affiché. On plafonne volontairement à 10 pages (1 000 fiches) pour qu'une
 * erreur de pagination ne fasse pas boucler l'écran.
 */
export async function loadWholeTeam(session: ApiSession): Promise<TeamMember[]> {
  const first = await listTeam({ page: 1 }, session);
  const pages = Math.min(first.meta.totalPages ?? 1, 10);
  if (pages <= 1) return first.data;

  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, index) =>
      listTeam({ page: index + 2 }, session).catch(() => null),
    ),
  );

  return mergeTeam(first.data, ...rest.map((page) => page?.data));
}
