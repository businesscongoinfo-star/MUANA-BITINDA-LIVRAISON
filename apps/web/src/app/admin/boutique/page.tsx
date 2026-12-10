import { listShopOrders, listShopProducts } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { BoutiqueAdmin } from "./boutique-admin";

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
  let problem: AdminApiProblem | null = null;

  try {
    [products, orders] = await Promise.all([
      listShopProducts(session),
      listShopOrders({}, session),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("boutique/titre")}
        </h1>
        <p className="mt-1 text-sm text-muted">{text("boutique/sous-titre")}</p>
      </div>

      {problem ? (
        <ApiErrorPanel problem={problem} />
      ) : (
        <BoutiqueAdmin
          products={products}
          orders={orders?.data ?? []}
          newCount={orders?.meta.newCount ?? 0}
        />
      )}
    </div>
  );
}
