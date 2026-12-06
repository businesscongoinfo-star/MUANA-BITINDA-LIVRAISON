import Link from "next/link";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import {
  getProfile,
  getSettings,
  type IntegrationSettings,
  type Profile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SettingsForms, TestEmailPanel } from "./forms";

export const instant = false;

export default async function SettingsPage() {
  const session = await readSession();

  let profile: Profile | null = null;
  let settings: IntegrationSettings | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    [profile, settings] = await Promise.all([
      getProfile(session),
      getSettings(session),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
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

      {profile && settings ? (
        <div className="mt-5 space-y-5">
          <SettingsForms profile={profile} />
          <IntegrationsCard settings={settings} />
          <AccountCard profile={profile} settings={settings} />
        </div>
      ) : (
        !problem && (
          <p className="mt-6 text-sm text-muted">
            Réglages indisponibles pour le moment.
          </p>
        )
      )}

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
    </>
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
              ? "Bac à sable Resend : tant que le domaine n'est pas vérifié, seul le compte Resend reçoit les messages."
              : settings.email.defaultEnabled
                ? "Envoi actif par défaut à l'enregistrement d'un colis."
                : "Envoi coupé par défaut (NOTIFY_EMAIL=0)."
          }
        />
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
