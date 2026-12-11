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
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const session = await readSession();
  const [products, rates] = await Promise.all([
    listVendorProducts(session).catch(() => []),
    listCategoryFees(session).catch(() => ({}) as Awaited<ReturnType<typeof listCategoryFees>>),
  ]);

  return (
    <ProductsClient products={products} currency={context.vendor.currency} rates={rates} />
  );
}
