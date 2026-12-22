import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { loadVendor } from "../data";
import { PageHeader } from "../ui";
import { PasswordCard } from "../password-card";
import { LogoutButton } from "../logout-button";
import { SettingsForm } from "./settings-form";
import { SubscriptionCard } from "./subscription-card";
import { readSession } from "@/lib/server-api";
import { getVendorSubscription } from "@/lib/api";

export const instant = false;
export const metadata = { title: "Paramètres — ma boutique" };

export default async function VendorSettingsPage() {
  const context = await loadVendor();
  const subscription = context
    ? await getVendorSubscription(await readSession()).catch(() => null)
    : null;
  if (!context) {
    return (
      <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[12px] text-amber-200">
        Ouvrez d&apos;abord votre boutique depuis le tableau de bord.
      </p>
    );
  }

  const { vendor } = context;
  const locale = await currentLocale();
  const text = adminText(locale);

  // La fiche publique engage la marque : seul le propriétaire la modifie. Un
  // membre garde son mot de passe, qui est un droit personnel.
  if (!context.can.shop) {
    return (
      <div className="space-y-3">
        <PageHeader
          title={text("fournisseur/nav-parametres")}
          description={text("fournisseur/reglages-identite-contacts-retrait-et-mot-de")}
        />
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          Le nom, le logo et l’ouverture de la boutique sont réservés au propriétaire.
        </p>
        <div className="rounded-xl border border-line bg-surface">
          <PasswordCard locale={locale} />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-4">
          <p className="text-[11px] text-muted">Quitter cet appareil</p>
          <LogoutButton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/nav-parametres")}
        description={text("fournisseur/reglages-identite-contacts-retrait-et-mot-de")}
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
          bannerUrl: vendor.bannerUrl ?? "",
          accentColor: vendor.accentColor ?? "",
        }}
      />
      {subscription && subscription.status !== "none" && (
        <SubscriptionCard
          key={`${subscription.paidUntil ?? ""}-${subscription.pending?.at ?? ""}`}
          locale={locale}
          view={subscription}
        />
      )}
    </div>
  );
}
