import { getProfile } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { Scanner } from "./scanner";

export const instant = false;

export default async function ScanPage() {
  const text = adminText(await currentLocale());
  const profile = await getProfile(await readSession()).catch(() => null);

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("scan/titre")}</h1>
      <p className="mt-1 text-sm text-muted">{text("scan/intro")}</p>
      <Scanner canUpdate={profile?.effectivePermissions?.includes("shipments.status") ?? false} />
    </div>
  );
}
