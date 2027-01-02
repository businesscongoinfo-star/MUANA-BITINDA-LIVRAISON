import { redirect } from "next/navigation";
import {
  DemoBannerGate,
  SiteFooter,
  SiteHeader,
} from "@/components/site-chrome";
import { decodeSessionUser } from "@/lib/firebase-session";
import { readSession } from "@/lib/server-api";
import { getProfile, internalUnreadCount, isAccountDisabled, isTwoFactorRequired } from "@/lib/api";
import { TwoFactorGate } from "@/components/two-factor-gate";
import { AdminNav } from "./admin-nav";
import { AccessGate } from "./access-notice";
import { NotStaff } from "./not-staff";

export const instant = false;

/**
 * Coquille de l'espace d'administration.
 *
 * Le proxy Next.js renvoie déjà les visiteurs sans cookie vers `/login` ; cette
 * seconde barrière couvre les jetons expirés entre deux requêtes et alimente
 * l'en-tête avec le nom du compte connecté.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await readSession();
  const user = decodeSessionUser(session.token);

  if (!user) redirect("/login?next=/admin");

  // L'adresse affichée vient du jeton ; le nom et le rôle affichés viennent de
  // l'API (source de vérité). Une API indisponible ne doit pas bloquer la page :
  // chaque écran affiche déjà son propre diagnostic.
  const answer = await getProfile(session).then(
    (profile) => ({ profile, codeRequired: false, disabled: false }),
    (cause: unknown) => ({ profile: null, codeRequired: isTwoFactorRequired(cause), disabled: isAccountDisabled(cause) }),
  );
  const { profile } = answer;

  // Mot de passe accepté, code pas encore saisi : l'API ne livre rien d'ici là.
  if (answer.codeRequired) {
    return (
      <>
        <SiteHeader />
        <TwoFactorGate />
        <SiteFooter compact />
      </>
    );
  }

  if (answer.disabled) return <NotStaff email={user.email ?? ""} disabled />;

  // Compte authentique, mais pas du personnel : un client ou une boutique. Lui
  // montrer le tableau de bord ne ferait qu'aligner des refus.
  if (profile && !profile.memberId) {
    return <NotStaff email={user.email ?? ""} />;
  }

  // Pastille « Messages » : compteur non bloquant (une API muette ne doit pas
  // empêcher la page de s'afficher).
  const unread = await internalUnreadCount(session).catch(() => 0);
  const displayName = profile?.fullName ?? user.name ?? null;
  // Le rôle vient de l'API (source de vérité). À défaut — API momentanément
  // injoignable — on retombe sur la revendication du jeton, puis sur
  // « inconnu » : la porte d'accès explique alors le problème au lieu de
  // laisser deviner.
  const role = profile?.role ?? user.role ?? null;

  return (
    <>
      {/* Le cadre du site ne s'imprime pas : il sortait avec les étiquettes. */}
      <div className="contents print:hidden">
        <SiteHeader active="admin" />
        <DemoBannerGate />
      </div>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-start gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:py-8 print:block print:max-w-none print:p-0">
        <div className="contents print:hidden">
          <AdminNav
            email={user.email ?? null}
            name={displayName}
            role={role}
            avatarUrl={profile?.avatarUrl ?? null}
            unreadMessages={unread}
          />
        </div>
        <main className="w-full min-w-0 flex-1">
          <AccessGate role={role}>{children}</AccessGate>
        </main>
      </div>

      {/* Pied de page réduit : l'espace de travail n'est pas une page vitrine. */}
      <div className="contents print:hidden">
        <SiteFooter compact />
      </div>
    </>
  );
}
