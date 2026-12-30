import { listVendorInvites, listVendorTeam } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { currentLocale } from "@/lib/i18n/server";
import { adminText } from "@/lib/i18n/screens";
import { TeamClient } from "../team-client";

export const instant = false;
export const metadata = { title: "Équipe — ma boutique" };

export default async function VendorTeamPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-sm text-warn">
        {adminText(await currentLocale())("vendeur/eq-ouvrir")}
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
