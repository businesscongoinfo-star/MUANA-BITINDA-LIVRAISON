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
  type IntegrationSettings,
  type IntegrationsStatus,
  type Profile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SettingsForms, TestEmailPanel } from "./forms";
import { StorageCard } from "./storage-card";
import { SiteForm } from "./site-form";
import { IntegrationsForm } from "./integrations-form";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function SettingsPage() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let profile: Profile | null = null;
  let settings: IntegrationSettings | null = null;
  let integrations: IntegrationsStatus | null = null;
  let problem: AdminApiProblem | null = null;

  // Chaque appel est isolé : une panne de `/auth/settings` ne doit pas rendre
  // toute la page inaccessible (profil, mot de passe et photo restent utiles).
  // `getIntegrations` répond 403 aux rôles sans `settings.manage` : le résultat
  // est simplement ignoré, le formulaire n'est pas affiché.
  const [profileResult, settingsResult, integrationsResult, site] =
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
          {/* Les réglages publics (nom, téléphone, adresse imprimés sur les
              reçus) sont réservés à l'administrateur : le responsable les voit
              en lecture, il ne peut pas les modifier. */}
          {profile.role === "ADMIN" ? (
            <SiteForm site={site} />
          ) : (
            <SiteSettingsReadOnly text={text} site={site} />
          )}
          {settings ? (
            <>
              <IntegrationsCard text={text} settings={settings} />
              {profile.role === "ADMIN" && <StorageCard />}
              <AccountCard text={text} profile={profile} settings={settings} />
            </>
          ) : null}
          {/* Clés d'API (SMS, services externes) : réservées au super
              administrateur et à l'administrateur général — les deux rôles
              qui détiennent `settings.manage` côté API. */}
          {integrations &&
          (profile.role === "SUPER_ADMIN" || profile.role === "ADMIN") ? (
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

      {profile?.role === "ADMIN" || profile?.role === "MANAGER" ? (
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
            <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              {label}
            </dt>
            <dd className={value ? "" : "text-muted"}>{value || "—"}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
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
}: {
  text: AdminTranslator;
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
              ? `${settings.email.provider === "resend" ? "Resend" : "SMTP"} · ${settings.email.from}`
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
        {settings.email.sandbox && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/15 p-4 text-xs leading-relaxed text-amber-200 sm:col-span-2">
            <p className="font-semibold">
              {text("settings/les-messages-ne-partent-pas-encore-chez-les-cl")}
            </p>
            <p className="mt-1">
              L’expéditeur actuel ({settings.email.from}) est l’adresse de test
              de Resend. Tant qu’aucun domaine n’est vérifié, Resend n’accepte
              d’envoyer qu’à l’adresse du compte : le message est donc redirigé
              vers cette boîte, jamais vers le client.
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>
                Sur{" "}
                <a
                  href="https://resend.com/domains"
                  className="font-medium underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  resend.com/domains
                </a>
                , ajoutez <strong>muana-bitinda.com</strong>{" "}
                {text("settings/puis-recopiez-les-enregistrements-dns-spf-dk")}
              </li>
              <li>
                {text("settings/attendez-letat-verified-quelques-minutes-a-q")}
              </li>
              <li>
                Dans Vercel → API → Settings → Environment Variables, passez{" "}
                <code>MAIL_FROM</code> à{" "}
                <code>NATAPHIL &lt;contact@muana-bitinda.com&gt;</code>{" "}
                {text("settings/puis-redeployez")}
              </li>
            </ol>
            <p className="mt-2">
              {text("settings/jusque-la-tester-lenvoi-et-les-notifications-d")}
            </p>
          </div>
        )}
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

      <TestEmailPanel
        enabled={settings.email.configured}
        defaultTo={settings.account?.email ?? ""}
      />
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
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            active
              ? "bg-brand-soft text-brand-dark"
              : "bg-amber-500/15 text-amber-300"
          }`}
        >
          {active ? "Actif" : "Inactif"}
        </span>
      </div>
      <p className="mt-1 break-words text-[11px] text-muted">{detail}</p>
      {note && <p className="mt-1 text-[11px] text-muted/80">{note}</p>}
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
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            {text("settings/adresse-de-connexion")}
          </dt>
          <dd className="mt-0.5">{profile.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            {text("settings/role")}
          </dt>
          <dd className="mt-0.5">{profile.role}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            {text("settings/authentification")}
          </dt>
          <dd className="mt-0.5">Firebase ({settings.account.provider})</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            {text("settings/pays-de-travail")}
          </dt>
          <dd className="mt-0.5">
            {profile.countries.length > 0
              ? profile.countries.join(", ")
              : text("settings/tous")}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-muted">
        {text("settings/l-adresse-e-mail-et-le-role-se-modifient-dep")}
      </p>
    </section>
  );
}
