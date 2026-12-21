import { listVendorInvites, listVendorTeam } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { TeamClient } from "../team-client";

export const instant = false;
export const metadata = { title: "Équipe — ma boutique" };

export default async function VendorTeamPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[12px] text-amber-200">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }
  const session = await readSession();
  const [team, invites] = await Promise.all([
    listVendorTeam(session).catch(() => []),
    // Les codes ne concernent que le propriétaire : un membre n'a pas à les
    // voir, et l'API le refuse de toute façon.
    context.isOwner ? listVendorInvites(session).catch(() => []) : Promise.resolve([]),
  ]);
  return <TeamClient team={team} invites={invites} canManage={context.can.team} />;
}
