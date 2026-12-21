"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useDictionary } from "@/lib/i18n/client";
import { deniedScreen } from "./admin-nav";

/**
 * Explique un accès refusé au lieu d'afficher un écran vide.
 *
 * Le rôle est fourni par la coquille serveur (`layout.tsx`) ; ce composant ne
 * fait que choisir entre « contenu » et « cet écran ne vous est pas ouvert ».
 * L'API reste le juge : ce message est un confort, pas une protection.
 *
 * Quand le rôle est inconnu (API en train de se réveiller, jeton à rafraîchir),
 * l'écran **réessaie tout seul** en différé jusqu'à cinq fois : après une
 * connexion, le tableau de bord apparaît tout seul, sans rechargement manuel.
 */
export function AccessGate({
  role,
  children,
}: {
  role: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const { t } = useDictionary();
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);

  const roleMissing = !role;

  // Nouvelles tentatives espacées (3 s, puis 9 s, 18 s, 30 s, 45 s) : de quoi
  // couvrir le réveil d'une API Render (~40 s) sans spammer le serveur. Chaque
  // `refresh` re-rend la coquille serveur qui interroge l'API ; l'état client
  // (ce compteur) est conservé, donc la cadence tient sur toute la séquence.
  useEffect(() => {
    if (!roleMissing) return;
    if (attempts >= 5) return;
    const timer = window.setTimeout(() => {
      setAttempts((n) => n + 1);
      router.refresh();
    }, 3_000 * (attempts + 1));
    return () => window.clearTimeout(timer);
  }, [roleMissing, attempts, router]);

  // Rôle inconnu (API indisponible, jeton expiré) : on n'affiche pas un écran
  // dont on ne peut pas vérifier l'accès. L'API refuserait de toute façon, mais
  // l'utilisateur verrait une page vide criblée d'erreurs 403.
  if (roleMissing) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">{t.admin.nav.access.checkingTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {t.admin.nav.access.checkingText}
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm font-medium">
          <button
            type="button"
            onClick={() => {
              setAttempts(0);
              router.refresh();
            }}
            className="rounded-lg bg-brand px-3 py-2 text-white"
          >
            {t.admin.nav.access.retry}
          </button>
          <Link
            href="/login?next=/admin"
            className="rounded-lg border border-line px-3 py-2"
          >
            {t.admin.nav.access.reconnect}
          </Link>
          <Link href="/" className="rounded-lg border border-line px-3 py-2">
            {t.admin.nav.access.backToSite}
          </Link>
        </div>
      </div>
    );
  }

  const denied = deniedScreen(pathname, role);
  if (!denied) return <>{children}</>;

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/15 p-6 text-amber-200">
      <h1 className="text-lg font-semibold">{t.admin.nav.access.deniedTitle}</h1>
      <p className="mt-2 text-sm leading-relaxed">
        {t.admin.nav.access.deniedText.replace(
          "{screen}",
          t.admin.nav.deniedScreens[denied],
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-3 text-sm font-medium">
        <Link href="/admin" className="rounded-lg bg-brand px-3 py-2 text-white">
          {t.admin.nav.access.backToDashboard}
        </Link>
        <Link
          href="/admin/shipments"
          className="rounded-lg border border-amber-300 px-3 py-2"
        >
          {t.admin.nav.access.myShipments}
        </Link>
      </div>
    </div>
  );
}
