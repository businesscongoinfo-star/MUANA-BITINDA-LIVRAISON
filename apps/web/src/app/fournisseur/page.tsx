import {
  listCategoryFees,
  getVendorSession,
  getVendorStats,
  listVendorClients,
  listVendorOrders,
  listVendorProducts,
  listVendorTeam,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { VendorApplyForm, VendorDashboard } from "./vendor-dashboard";

export const instant = false;
export const metadata = { title: "Ma boutique" };

/**
 * Espace fournisseur.
 *
 * Trois états, tous rendus par la même page parce qu'ils se suivent :
 *  - pas encore de boutique → formulaire d'ouverture ;
 *  - boutique en attente → catalogue utilisable, vitrine en attente ;
 *  - boutique validée → tableau de bord complet.
 *
 * Le statut vient de l'API, jamais du navigateur : c'est lui qui décide si le
 * catalogue est vendable.
 */
export default async function VendorHome() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const t = dictionary(locale).shop;
  const session = await readSession();

  let payload: {
    vendorSession: Awaited<ReturnType<typeof getVendorSession>> | null;
    products: Awaited<ReturnType<typeof listVendorProducts>>;
    orders: Awaited<ReturnType<typeof listVendorOrders>>;
    clients: Awaited<ReturnType<typeof listVendorClients>>;
    team: Awaited<ReturnType<typeof listVendorTeam>>;
    stats: Awaited<ReturnType<typeof getVendorStats>> | null;
    rates: Awaited<ReturnType<typeof listCategoryFees>>;
    slug: string | null;
  } = {
    vendorSession: null,
    products: [],
    orders: [],
    clients: [],
    team: [],
    stats: null,
    rates: {} as Awaited<ReturnType<typeof listCategoryFees>>,
    slug: null,
  };
  let problem: AdminApiProblem | null = null;

  try {
    const vendorSession = await getVendorSession(session);
    const hasVendor = Boolean(vendorSession.vendor);

    // Une seule vague de requêtes : l'espace boutique doit s'ouvrir vite.
    const [products, orders, clients, team, stats, rates] = hasVendor
      ? await Promise.all([
          listVendorProducts(session).catch(() => []),
          listVendorOrders(session).catch(() => []),
          listVendorClients(session).catch(() => []),
          listVendorTeam(session).catch(() => []),
          getVendorStats(session).catch(() => null),
          listCategoryFees(session).catch(() => ({}) as Awaited<ReturnType<typeof listCategoryFees>>),
        ])
      : [[], [], [], [], null, {} as Awaited<ReturnType<typeof listCategoryFees>>];

    payload = {
      vendorSession,
      products,
      orders,
      clients,
      team,
      stats,
      rates,
      slug: vendorSession.vendor?.slug ?? null,
    };
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (problem) {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">{text("fournisseur/titre")}</h2>
        <ApiErrorPanel problem={problem} />
      </div>
    );
  }

  const vendorSession = payload.vendorSession;

  if (!vendorSession?.vendor) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">{text("fournisseur/creer-titre")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{text("fournisseur/creer-texte")}</p>
        </div>
        <VendorApplyForm />
      </div>
    );
  }

  return (
    <VendorDashboard
      vendor={vendorSession.vendor}
      // Les réglages sont pré-remplis avec la fiche réelle : sans cela,
      // enregistrer ses horaires de retrait depuis « Réglages » effaçait la
      // description, la ville et le contact de la boutique.
      shop={{
        name: vendorSession.vendor.name,
        description: vendorSession.vendor.description ?? "",
        city: vendorSession.vendor.city ?? "",
        country: vendorSession.vendor.country ?? "",
        phone: vendorSession.vendor.phone ?? "",
        contactName: vendorSession.vendor.contactName ?? "",
        email: vendorSession.vendor.email ?? vendorSession.email ?? "",
        pickupInfo: vendorSession.vendor.pickupInfo ?? "",
        logoUrl: vendorSession.vendor.logoUrl ?? "",
      }}
      locale={locale}
      products={payload.products}
      orders={payload.orders}
      clients={payload.clients}
      team={payload.team}
      rates={payload.rates}
      stats={payload.stats}
      labels={{
        articles: text("fournisseur/articles"),
        commandes: text("fournisseur/commandes"),
        ventes: text("fournisseur/ventes"),
        aPreparer: text("fournisseur/a-preparer"),
        enPreparation: text("fournisseur/en-preparation"),
        prete: text("fournisseur/prete"),
        marquerPreparation: text("fournisseur/marquer-preparation"),
        marquerPrete: text("fournisseur/marquer-prete"),
        sansCoordonnees: text("fournisseur/sans-coordonnees"),
        commission: text("fournisseur/commission"),
        reglages: text("fournisseur/reglages"),
        enregistrer: text("fournisseur/enregistrer"),
        retrait: text("fournisseur/retrait"),
        attenteTitre: text("fournisseur/attente-titre"),
        attenteTexte: text("fournisseur/attente-texte"),
        suspendueTexte: text("fournisseur/suspendue-texte"),
        fermeeTexte: text("fournisseur/fermee-texte"),
        rouvrir: text("fournisseur/rouvrir"),
        fermer: text("fournisseur/fermer"),
        aucuneCommande: text("fournisseur/aucune-commande"),
        emptyCatalog: t.emptyCatalog,
        publicLink: `/boutique/b/${payload.slug ?? ""}`,
      }}
    />
  );
}
