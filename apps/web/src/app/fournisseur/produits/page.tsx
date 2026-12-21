import { listCategoryFees, listVendorProducts } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { ProductsClient } from "../products-client";

export const instant = false;
export const metadata = { title: "Produits — ma boutique" };

export default async function VendorProductsPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[12px] text-amber-200">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const session = await readSession();
  const [products, rates] = await Promise.all([
    listVendorProducts(session).catch(() => []),
    listCategoryFees(session).catch(() => ({}) as Awaited<ReturnType<typeof listCategoryFees>>),
  ]);

  // Un membre sans droit « articles » voit le catalogue en lecture seule :
  // c'est utile en préparation (« est-ce que ce carton existe encore ? »),
  // mais il ne peut rien publier ni modifier.
  if (!context.can.products) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          Votre accès ne permet pas de modifier les articles : le catalogue est en lecture
          seule. Demandez le droit « Articles » au propriétaire de la boutique.
        </p>
        <ProductsClient
          products={products}
          currency={context.vendor.currency}
          rates={rates}
          readOnly
          publicHref={`/boutique/b/${context.vendor.slug}`}
        />
      </div>
    );
  }

  return (
    <ProductsClient
      products={products}
      currency={context.vendor.currency}
      rates={rates}
      publicHref={`/boutique/b/${context.vendor.slug}`}
    />
  );
}
