"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { deniedScreen } from "./admin-nav";

/**
 * Explique un accès refusé au lieu d'afficher un écran vide.
 *
 * Le rôle est fourni par la coquille serveur (`layout.tsx`) ; ce composant ne
 * fait que choisir entre « contenu » et « cet écran ne vous est pas ouvert ».
 * L'API reste le juge : ce message est un confort, pas une protection.
 */
export function AccessGate({
  role,
  children,
}: {
  role: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "";

  // Rôle inconnu (API indisponible, jeton expiré) : on n'affiche pas un écran
  // dont on ne peut pas vérifier l'accès. L'API refuserait de toute façon, mais
  // l'utilisateur verrait une page vide criblée d'erreurs 403.
  if (!role) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">Vérification de vos droits…</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Le serveur n’a pas pu confirmer votre rôle. Rechargez la page ; si le
          message persiste, reconnectez-vous.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm font-medium">
          <Link href="/login?next=/admin" className="rounded-lg bg-brand px-3 py-2 text-white">
            Se reconnecter
          </Link>
          <Link href="/" className="rounded-lg border border-line px-3 py-2">
            Retour au site
          </Link>
        </div>
      </div>
    );
  }

  const denied = deniedScreen(pathname, role);
  if (!denied) return <>{children}</>;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
      <h1 className="text-lg font-semibold">Écran réservé</h1>
      <p className="mt-2 text-sm leading-relaxed">
        Votre compte n’a pas accès à « {denied} ». Demandez à un administrateur
        de vous accorder la permission correspondante si votre poste l’exige.
      </p>
      <div className="mt-4 flex flex-wrap gap-3 text-sm font-medium">
        <Link href="/admin" className="rounded-lg bg-brand px-3 py-2 text-white">
          Retour au tableau de bord
        </Link>
        <Link
          href="/admin/shipments"
          className="rounded-lg border border-amber-300 px-3 py-2"
        >
          Mes expéditions
        </Link>
      </div>
    </div>
  );
}
