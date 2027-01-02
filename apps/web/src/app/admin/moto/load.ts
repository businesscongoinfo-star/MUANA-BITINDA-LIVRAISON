import "server-only";
import { describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { getProfile } from "@/lib/api";
import { readSession } from "@/lib/server-api";

/** Données d'un écran, ou le diagnostic à montrer à leur place. */
export async function load<T>(work: () => Promise<T>): Promise<{ data: T; problem: null } | { data: null; problem: AdminApiProblem }> {
  try {
    return { data: await work(), problem: null };
  } catch (cause) {
    return { data: null, problem: await describeApiProblem(cause) };
  }
}

/** Tarifs, comptes et commissions : les boutons n'apparaissent qu'à qui peut s'en servir. */
export const isSuperAdmin = async () =>
  getProfile(await readSession()).then((profile) => profile?.canManageStaff === true, () => false);
