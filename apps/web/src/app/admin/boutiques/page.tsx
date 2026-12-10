import {
  getMarketplaceSettings,
  getShopStats,
  listVendors,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import {
  MarketplaceSettingsForm,
  MarketplaceSummary,
  VendorCard,
} from "./vendor-panel";

export const instant = false;
export const metadata = { title: "Boutiques fournisseurs" };

/**
 * Boutiques des fournisseurs.
 *
 * Cette page est le poste de commande de la place de marché : on y approuve les
 * vendeurs, on fixe leur commission et on lit ce que la plateforme a gagné.
 * Les commandes, elles, restent dans `/admin/boutique` : c'est là que
 * l'opérateur traite un client, et c'est volontairement le seul endroit où le
 * nom et le téléphone apparaissent.
 */
export default async function AdminVendors() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const session = await readSession();

  let vendors: Awaited<ReturnType<typeof listVendors>> = [];
  let settings: Awaited<ReturnType<typeof getMarketplaceSettings>> | null = null;
  let stats: Awaited<ReturnType<typeof getShopStats>> | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    [vendors, settings, stats] = await Promise.all([
      listVendors({}, session),
      getMarketplaceSettings(session),
      getShopStats(session),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  const pending = vendors.filter((vendor) => vendor.status === "PENDING").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("boutique/place-titre")}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          {text("boutique/place-sous-titre")}
        </p>
      </div>

      {problem ? (
        <ApiErrorPanel problem={problem} />
      ) : (
        <>
          <MarketplaceSummary
            vendors={stats?.vendors ?? vendors.length}
            pending={stats?.pendingVendors ?? pending}
            commissionCents={stats?.commissionCents ?? 0}
          />

          <details className="rounded-xl border border-line bg-surface">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              {text("fournisseur/reglages")}
            </summary>
            <div className="border-t border-line p-4">
              {settings ? (
                <MarketplaceSettingsForm settings={settings} />
              ) : (
                <p className="text-[11px] text-muted">{text("boutique/place-aucune")}</p>
              )}
            </div>
          </details>

          {vendors.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-8 text-center text-xs text-muted">
              {text("boutique/place-aucune")}
            </p>
          ) : (
            <ul className="space-y-3">
              {vendors.map((vendor) => (
                <VendorCard key={vendor.id} vendor={vendor} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
