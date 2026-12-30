import { listCategoryFees, listVendorProducts } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { ProductsClient } from "../products-client";
import { Notice } from "../ui";

export const instant = false;
export const metadata = { title: "Articles — ma boutique" };

export default async function VendorProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const text = adminText(await currentLocale());
  const context = await loadVendor();
  if (!context) return <Notice>{text("vendeur/sans-boutique")}</Notice>;

  const session = await readSession();
  const [products, rates, params] = await Promise.all([
    listVendorProducts(session).catch(() => null),
    listCategoryFees(session).catch(() => ({}) as Awaited<ReturnType<typeof listCategoryFees>>),
    searchParams,
  ]);
  if (products === null) {
    return <Notice tone="danger">{text("vendeur/erreur-chargement")}</Notice>;
  }

  return (
    <ProductsClient
      products={products}
      currency={context.vendor.currency}
      rates={rates}
      readOnly={!context.can.products}
      startAdding={params.nouveau === "1"}
    />
  );
}
