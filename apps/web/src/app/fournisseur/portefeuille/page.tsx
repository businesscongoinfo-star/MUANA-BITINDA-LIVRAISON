import { PrintLink } from "@/components/print-link";
import { getVendorWallet } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { Notice, PageHeader } from "../ui";
import { WalletClient } from "./wallet-client";

export const instant = false;
export const metadata = { title: "Portefeuille — ma boutique" };

export default async function VendorWalletPage() {
  const text = adminText(await currentLocale());
  const context = await loadVendor();
  if (!context) return <Notice>{text("vendeur/sans-boutique")}</Notice>;

  const wallet = context.isOwner
    ? await getVendorWallet(await readSession()).catch(() => null)
    : null;

  return (
    <>
      <PageHeader
        title={text("portefeuille/titre")}
        description={text("portefeuille/intro")}
        action={
          wallet && (
            <PrintLink href="/fournisseur/rapport/portefeuille">{text("impression/imprimer")}</PrintLink>
          )
        }
      />
      {!context.isOwner ? (
        <Notice>{text("portefeuille/reserve")}</Notice>
      ) : !wallet ? (
        <Notice tone="danger">{text("portefeuille/erreur")}</Notice>
      ) : (
        <WalletClient
          wallet={wallet}
          phone={context.vendor.phone ?? ""}
          holder={context.vendor.contactName ?? ""}
        />
      )}
    </>
  );
}
