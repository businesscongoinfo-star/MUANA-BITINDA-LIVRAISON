import { PrintLink } from "@/components/print-link";
import {
  getPaymentMethods,
  listShopChannels,
  listShopOrders,
  listShopProducts,
  listShopSettings,
  listShopStaff,
  listTeamMembers,
} from "@/lib/api";
import { siteUrl } from "@/lib/site-url";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { BoutiqueAdmin } from "./boutique-admin";
import { ShopChannelsPanel } from "./shop-channels-panel";
import { ShopSettingsForm } from "./shop-settings-form";
import { ShopStaffPanel } from "./shop-staff-panel";

export const instant = false;
export const metadata = { title: "Boutique" };

/**
 * Boutique : articles et commandes.
 *
 * Deux listes sur le même écran parce qu'elles se répondent : une commande
 * reçue se traite en vérifiant le stock de l'article, et publier/dépublier se
 * décide en voyant ce qui se commande.
 *
 * Réservé à `settings.manage` côté API ; un refus est affiché tel quel plutôt
 * que traduit en écran vide.
 */
export default async function AdminBoutique() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const session = await readSession();

  let products: Awaited<ReturnType<typeof listShopProducts>> = [];
  let orders: Awaited<ReturnType<typeof listShopOrders>> | null = null;
  let settings: Awaited<ReturnType<typeof listShopSettings>> | null = null;
  let staff: Awaited<ReturnType<typeof listShopStaff>> = [];
  let members: Awaited<ReturnType<typeof listTeamMembers>> = [];
  let channels: Awaited<ReturnType<typeof listShopChannels>> = [];
  let mobileMoney: boolean | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    [products, orders] = await Promise.all([
      listShopProducts(session),
      listShopOrders({}, session),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  // Réglages, équipe et plateformes : une défaillance de l'un de ces appels
  // ne doit pas vider la liste des articles. Chacun retombe donc sur sa
  // valeur neutre, et la page reste utilisable.
  if (!problem) {
    [settings, staff, members, channels, mobileMoney] = await Promise.all([
      listShopSettings(session).catch(() => null),
      listShopStaff(session).catch(() => []),
      listTeamMembers(session).catch(() => []),
      listShopChannels(session).catch(() => []),
      getPaymentMethods().then(
        (methods) => methods.monerails.configured,
        () => null,
      ),
    ]);
  }

  // Origine publique : le flux doit être copiable tel quel dans une
  // plateforme publicitaire, donc avec le domaine du site.
  const feedUrl = `${siteUrl()}/boutique/flux.xml`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("boutique/titre")}
          </h1>
          <p className="mt-1 text-sm text-muted">{text("boutique/sous-titre")}</p>
        </div>
        <PrintLink href="/admin/rapport/commandes">{text("impression/commandes")}</PrintLink>
      </div>

      {problem ? (
        <ApiErrorPanel problem={problem} />
      ) : (
        <div className="space-y-6">
          <BoutiqueAdmin
            products={products}
            orders={orders?.data ?? []}
            newCount={orders?.meta.newCount ?? 0}
            currency={settings?.defaultCurrency ?? "XAF"}
          />

          <details className="rounded-xl border border-line bg-surface" open={false}>
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              {text("boutique/reglages-titre")}
            </summary>
            <div className="border-t border-line p-4">
              {settings ? (
                <ShopSettingsForm settings={settings} mobileMoney={mobileMoney} />
              ) : (
                <p className="text-sm text-danger">{text("boutique/reglages-indisponibles")}</p>
              )}
            </div>
          </details>

          <details className="rounded-xl border border-line bg-surface">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              {text("boutique/onglet-equipe")}
            </summary>
            <div className="border-t border-line p-4">
              <ShopStaffPanel staff={staff} members={members} />
            </div>
          </details>

          <details className="rounded-xl border border-line bg-surface">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              {text("boutique/plateformes-titre")}
            </summary>
            <div className="border-t border-line p-4">
              <ShopChannelsPanel channels={channels} feedUrl={feedUrl} />
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
