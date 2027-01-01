import Link from "next/link";
import { LOCALE_LABELS } from "@mb/shared";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import {
  getIntegrations,
  getProfile,
  getSettings,
  getSiteSettings,
  getTwoFactor,
  type IntegrationSettings,
  type IntegrationsStatus,
  type Profile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SettingsForms } from "./forms";
import { StorageCard } from "./storage-card";
import { TwoFactorCard } from "./two-factor-card";
import { SiteForm } from "./site-form";
import { IntegrationsForm } from "./integrations-form";
import { PushAlerts } from "@/components/push-alerts";
import { dictionary } from "@/lib/i18n";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function SettingsPage() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const session = await readSession();

  let profile: Profile | null = null;
  let settings: IntegrationSettings | null = null;
  let integrations: IntegrationsStatus | null = null;
  let problem: AdminApiProblem | null = null;

  // Chaque appel est isolé : une panne de `/auth/settings` ne doit pas rendre
  // toute la page inaccessible (profil, mot de passe et photo restent utiles).
  // `getIntegrations` répond 403 aux rôles sans `settings.manage` : le résultat
  // est simplement ignoré, le formulaire n'est pas affiché.
  const [profileResult, settingsResult, integrationsResult, site, twoFactor] =
    await Promise.all([
      getProfile(session).then(
        (value) => ({ ok: true as const, value }),
        (reason: unknown) => ({ ok: false as const, reason }),
      ),
      getSettings(session).then(
        (value) => ({ ok: true as const, value }),
        (reason: unknown) => ({ ok: false as const, reason }),
      ),
      getIntegrations(session).then(
        (value) => ({ ok: true as const, value }),
        () => ({ ok: false as const }),
      ),
      getSiteSettings(),
      getTwoFactor(session).catch(() => null),
    ]);

  if (profileResult.ok) profile = profileResult.value;
  if (settingsResult.ok) {
    settings = settingsResult.value;
  } else {
    problem = await describeApiProblem(settingsResult.reason);
  }
  if (integrationsResult.ok) integrations = integrationsResult.value;

  if (!profile && !profileResult.ok) {
    problem = problem ?? (await describeApiProblem(profileResult.reason));
  }

  // Les deux rôles qui détiennent `settings.manage` côté API.
  const canManage = profile?.role === "SUPER_ADMIN" || profile?.role === "ADMIN";

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("settings/reglages")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {text("settings/votre-profil-votre-mot-de-passe-et-l-etat-de")}
        </p>
      </div>

      {problem && <ApiErrorPanel problem={problem} />}

      {profile ? (
        <div className="mt-5 space-y-5">
          <SettingsForms profile={profile} />
          <PushAlerts labels={dictionary(locale).push} locale={locale} intro="staff" />
          {twoFactor && <TwoFactorCard status={twoFactor} />}
          {/* Les réglages publics (nom, téléphone, adresse imprimés sur les
              reçus) sont réservés à l'administrateur : le responsable les voit
              en lecture, il ne peut pas les modifier. */}
          {canManage ? (
            <SiteForm site={site} />
          ) : (
            <SiteSettingsReadOnly text={text} site={site} />
          )}
          {settings ? (
            <>
              <IntegrationsCard text={text} settings={settings} canManage={canManage} />
              {canManage && <StorageCard />}
              <AccountCard text={text} profile={profile} settings={settings} />
            </>
          ) : null}
          {/* Clés d'API (SMS, services externes) : réservées au super
              administrateur et à l'administrateur général — les deux rôles
              qui détiennent `settings.manage` côté API. */}
          {integrations && canManage ? (
            <IntegrationsForm status={integrations} />
          ) : null}
        </div>
      ) : (
        !problem && (
          <p className="mt-6 text-sm text-muted">
            {text("settings/reglages-indisponibles-pour-le-moment")}
          </p>
        )
      )}

      {canManage || profile?.role === "MANAGER" ? (
      <p className="mt-6 text-xs text-muted">
        Besoin de gérer l&apos;équipe ou les agences ?{" "}
        <Link
          href="/admin/team"
          className="font-medium text-brand hover:underline"
        >
          {text("settings/equipe")}
        </Link>{" "}
        ·{" "}
        <Link
          href="/admin/agencies"
          className="font-medium text-brand hover:underline"
        >
          Agences
        </Link>
      </p>
      ) : null}
    </>
  );
}

/**
 * Réglages publics en lecture seule.
 *
 * Un responsable ne peut pas les modifier (permission `settings.manage` côté
 * API) : plutôt que de lui montrer un formulaire qui échouerait, on affiche les
 * valeurs telles qu'elles apparaissent sur le site et les reçus.
 */
function SiteSettingsReadOnly({
  text,
  site,
}: {
  text: AdminTranslator;
  site: Awaited<ReturnType<typeof getSiteSettings>>;
}) {
  const rows: [string, string | null | undefined][] = [
    [text("settings/nom-affiche"), site?.brandName],
    [text("settings/accroche"), site?.tagline],
    [text("settings/e-mail"), site?.email],
    [text("settings/adresse"), site?.address],
    [text("settings/ville"), site?.city],
    [text("settings/pays"), site?.country],
    [text("settings/horaires"), site?.hours],
    [
      text("settings/langue-du-site-public"),
      LOCALE_LABELS[
        (site?.defaultLocale && site.defaultLocale in LOCALE_LABELS
          ? site.defaultLocale
          : "fr") as keyof typeof LOCALE_LABELS
      ],
    ],
  ];

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("settings/coordonnees-publiques-du-site")}</h2>
      <p className="mt-1 text-xs text-muted">
        {text("settings/ces-informations-apparaissent-sur-le-site-et-s")}
      </p>
      <dl className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-xs font-semibold text-muted">
              {label}
            </dt>
            <dd className={value ? "" : "text-muted"}>{value || "—"}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-4 text-xs font-semibold text-muted">
        {text("settings/bureaux-et-numeros")}
      </h3>
      <ul className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
        {(site?.contacts ?? []).map((contact, index) => (
          <li
            key={`${contact.label}-${index}`}
            className="rounded-lg border border-line px-3 py-2"
          >
            <p className="font-medium">{contact.label}</p>
            <p className="text-muted">{contact.phone}</p>
            {contact.whatsapp && contact.whatsapp !== contact.phone && (
              <p className="text-muted">WhatsApp : {contact.whatsapp}</p>
            )}
            {contact.location && <p className="text-muted">{contact.location}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** État des intégrations : ce qui part vraiment, sans révéler de secret. */
function IntegrationsCard({
  text,
  settings,
  canManage,
}: {
  text: AdminTranslator;
  canManage: boolean;
  settings: IntegrationSettings;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">
        {text("settings/notifications-et-base-de-donnees")}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {text("settings/ces-reglages-se-pilotent-depuis-les-variable")}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <StatusRow
          title={text("settings/emails-transactionnels")}
          active={settings.email.configured}
          detail={
            settings.email.configured
              ? settings.email.from
              : text("settings/non-configures-les-messages-sont-seulement-jou")
          }
          note={
            settings.email.sandbox
              ? text("settings/bac-a-sable-resend-tant-que-le-domaine-d-envoi")
              : settings.email.defaultEnabled
                ? text("settings/envoi-actif-par-defaut-a-l-enregistrement-d-un")
                : text("settings/envoi-coupe-par-defaut-notify-email-0")
          }
        />
        <StatusRow
          title="SMS"
          active={settings.sms.enabled}
          detail={
            settings.sms.enabled
              ? `Activés${settings.sms.provider ? ` · ${settings.sms.provider}` : ""}`
              : text("settings/desactives-aucun-cout-d-envoi")
          }
          note={text("settings/chaque-sms-est-facture-l-activation-reste-volo")}
        />
        <StatusRow
          title={text("settings/base-de-donnees")}
          active={settings.database === "firestore"}
          detail={
            settings.database === "firestore"
              ? text("settings/firestore-connecte-les-donnees-sont-persistees")
              : text("settings/mode-demonstration-les-donnees-ne-sont-pas-con")
          }
        />
        <StatusRow
          title={text("settings/site-public")}
          active={Boolean(settings.site)}
          detail={settings.site ?? text("settings/url-publique-non-definie")}
          note={text("settings/utilisee-dans-les-e-mails-suivi-et-recu")}
        />
      </div>

      {canManage && (
        <Link
          href="/admin/emails"
          className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-medium hover:border-foreground"
        >
          {text("emails/regler")}
        </Link>
      )}
    </section>
  );
}

function StatusRow({
  title,
  active,
  detail,
  note,
}: {
  title: string;
  active: boolean;
  detail: string;
  note?: string;
}) {
  return (
    <div className="rounded-lg border border-line/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold">{title}</p>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            active
              ? "bg-brand-soft text-brand-dark"
              : "bg-amber-500/15 text-amber-300"
          }`}
        >
          {active ? "Actif" : "Inactif"}
        </span>
      </div>
      <p className="mt-1 break-words text-[13px] text-muted">{detail}</p>
      {note && <p className="mt-1 text-[13px] text-muted">{note}</p>}
    </div>
  );
}

function AccountCard({
  text,
  profile,
  settings,
}: {
  text: AdminTranslator;
  profile: Profile;
  settings: IntegrationSettings;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("settings/compte")}</h2>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[13px] text-muted">
            {text("settings/adresse-de-connexion")}
          </dt>
          <dd className="mt-0.5">{profile.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">
            {text("settings/role")}
          </dt>
          <dd className="mt-0.5">{profile.role}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">
            {text("settings/authentification")}
          </dt>
          <dd className="mt-0.5">Firebase ({settings.account.provider})</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">
            {text("settings/pays-de-travail")}
          </dt>
          <dd className="mt-0.5">
            {profile.countries.length > 0
              ? profile.countries.join(", ")
              : text("settings/tous")}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[13px] text-muted">
        {text("settings/l-adresse-e-mail-et-le-role-se-modifient-dep")}
      </p>
    </section>
  );
}
