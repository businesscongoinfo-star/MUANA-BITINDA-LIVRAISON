import Link from "next/link";
import { LOCALE_LABELS } from "@mb/shared";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import {
  getProfile,
  getSettings,
  getSiteSettings,
  type IntegrationSettings,
  type Profile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SettingsForms, TestEmailPanel } from "./forms";
import { SiteForm } from "./site-form";

export const instant = false;

export default async function SettingsPage() {
  const session = await readSession();

  let profile: Profile | null = null;
  let settings: IntegrationSettings | null = null;
  let problem: AdminApiProblem | null = null;

  // Chaque appel est isolé : une panne de `/auth/settings` ne doit pas rendre
  // toute la page inaccessible (profil, mot de passe et photo restent utiles).
  const [profileResult, settingsResult, site] = await Promise.all([
    getProfile(session).then(
      (value) => ({ ok: true as const, value }),
      (reason: unknown) => ({ ok: false as const, reason }),
    ),
    getSettings(session).then(
      (value) => ({ ok: true as const, value }),
      (reason: unknown) => ({ ok: false as const, reason }),
    ),
    getSiteSettings(),
  ]);

  if (profileResult.ok) profile = profileResult.value;
  if (settingsResult.ok) {
    settings = settingsResult.value;
  } else {
    problem = await describeApiProblem(settingsResult.reason);
  }

  if (!profile && !profileResult.ok) {
    problem = problem ?? (await describeApiProblem(profileResult.reason));
  }

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Réglages
        </h1>
        <p className="mt-1 text-sm text-muted">
          Votre profil, votre mot de passe et l&apos;état des notifications.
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
            <SiteSettingsReadOnly site={site} />
          )}
          {settings ? (
            <>
              <IntegrationsCard settings={settings} />
              <AccountCard profile={profile} settings={settings} />
            </>
          ) : null}
        </div>
      ) : (
        !problem && (
          <p className="mt-6 text-sm text-muted">
            Réglages indisponibles pour le moment.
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
          Équipe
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
  site,
}: {
  site: Awaited<ReturnType<typeof getSiteSettings>>;
}) {
  const rows: [string, string | null | undefined][] = [
    ["Nom affiché", site?.brandName],
    ["Accroche", site?.tagline],
    ["E-mail", site?.email],
    ["Adresse", site?.address],
    ["Ville", site?.city],
    ["Pays", site?.country],
    ["Horaires", site?.hours],
    [
      "Langue du site public",
      LOCALE_LABELS[
        (site?.defaultLocale && site.defaultLocale in LOCALE_LABELS
          ? site.defaultLocale
          : "fr") as keyof typeof LOCALE_LABELS
      ],
    ],
  ];

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Coordonnées publiques du site</h2>
      <p className="mt-1 text-xs text-muted">
        Ces informations apparaissent sur le site et sur les reçus. Seul un
        administrateur peut les modifier.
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
        Bureaux et numéros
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
function IntegrationsCard({ settings }: { settings: IntegrationSettings }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">
        Notifications et base de données
      </h2>
      <p className="mt-1 text-xs text-muted">
        Ces réglages se pilotent depuis les variables d&apos;environnement du
        serveur : la page se contente de vérifier qu&apos;elles sont actives.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <StatusRow
          title="E-mails transactionnels"
          active={settings.email.configured}
          detail={
            settings.email.configured
              ? `${settings.email.provider === "resend" ? "Resend" : "SMTP"} · ${settings.email.from}`
              : "Non configurés : les messages sont seulement journalisés (dry-run)."
          }
          note={
            settings.email.sandbox
              ? "Bac à sable Resend : tant que le domaine d'envoi n'est pas vérifié, vos clients ne reçoivent rien."
              : settings.email.defaultEnabled
                ? "Envoi actif par défaut à l'enregistrement d'un colis."
                : "Envoi coupé par défaut (NOTIFY_EMAIL=0)."
          }
        />
        {settings.email.sandbox && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 sm:col-span-2">
            <p className="font-semibold">
              Les messages ne partent pas encore chez les clients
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
                , ajoutez <strong>muana-bitinda.com</strong> puis recopiez les
                enregistrements DNS (SPF, DKIM) chez votre hébergeur.
              </li>
              <li>
                Attendez l’état « Verified » (quelques minutes à quelques
                heures).
              </li>
              <li>
                Dans Vercel → API → Settings → Environment Variables, passez{" "}
                <code>MAIL_FROM</code> à{" "}
                <code>NATAPHIL &lt;contact@muana-bitinda.com&gt;</code>,
                puis redéployez.
              </li>
            </ol>
            <p className="mt-2">
              Jusque-là, « Tester l’envoi » et les notifications de colis
              arrivent dans votre boîte avec un bandeau indiquant le
              destinataire réel — de quoi vérifier la mise en page sans rien
              envoyer à un client.
            </p>
          </div>
        )}
        <StatusRow
          title="SMS"
          active={settings.sms.enabled}
          detail={
            settings.sms.enabled
              ? `Activés${settings.sms.provider ? ` · ${settings.sms.provider}` : ""}`
              : "Désactivés (aucun coût d'envoi)."
          }
          note="Chaque SMS est facturé : l'activation reste volontaire."
        />
        <StatusRow
          title="Base de données"
          active={settings.database === "firestore"}
          detail={
            settings.database === "firestore"
              ? "Firestore connecté : les données sont persistées."
              : "Mode démonstration : les données ne sont pas conservées."
          }
        />
        <StatusRow
          title="Site public"
          active={Boolean(settings.site)}
          detail={settings.site ?? "URL publique non définie."}
          note="Utilisée dans les e-mails (suivi et reçu)."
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
              : "bg-amber-50 text-amber-700"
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
  profile,
  settings,
}: {
  profile: Profile;
  settings: IntegrationSettings;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Compte</h2>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            Adresse de connexion
          </dt>
          <dd className="mt-0.5">{profile.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            Rôle
          </dt>
          <dd className="mt-0.5">{profile.role}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            Authentification
          </dt>
          <dd className="mt-0.5">Firebase ({settings.account.provider})</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-muted">
            Pays de travail
          </dt>
          <dd className="mt-0.5">
            {profile.countries.length > 0
              ? profile.countries.join(", ")
              : "Tous"}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-muted">
        L&apos;adresse e-mail et le rôle se modifient depuis la fiche équipe,
        par un administrateur.
      </p>
    </section>
  );
}
