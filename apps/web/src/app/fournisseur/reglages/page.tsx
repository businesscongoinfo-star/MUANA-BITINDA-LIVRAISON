import { currentLocale } from "@/lib/i18n/server";
import { loadVendor } from "../data";
import { PageHeader } from "../ui";
import { SettingsForm } from "./settings-form";

export const instant = false;
export const metadata = { title: "Paramètres — ma boutique" };

export default async function VendorSettingsPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const { vendor } = context;
  const locale = await currentLocale();

  return (
    <div className="space-y-3">
      <PageHeader
        title="Paramètres"
        description="Identité de la boutique, contacts, retrait et mot de passe."
      />
      <SettingsForm
        locale={locale}
        open={vendor.open}
        shop={{
          name: vendor.name,
          description: vendor.description ?? "",
          city: vendor.city ?? "",
          country: vendor.country ?? "",
          phone: vendor.phone ?? "",
          contactName: vendor.contactName ?? "",
          email: vendor.email ?? context.vendorSession.email ?? "",
          pickupInfo: vendor.pickupInfo ?? "",
          logoUrl: vendor.logoUrl ?? "",
        }}
      />
    </div>
  );
}
