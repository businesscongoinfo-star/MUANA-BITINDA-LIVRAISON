"use client";

import { useRouter } from "next/navigation";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState } from "react";
import { logOut } from "@/lib/firebase-auth";
import { SHOP_SIGN_IN } from "@/lib/shop-account";

/**
 * Déconnexion de l'espace boutique.
 *
 * Efface le jeton Firebase **et** le cookie de session, puis renvoie vers la
 * connexion avec le retour prévu sur `/fournisseur` : se reconnecter ne doit pas
 * obliger à re-chercher l'adresse. Le comptoir d'une boutique est souvent un
 * appareil partagé — la sortie doit être franche, pas une simple redirection.
 */
export function LogoutButton({ className }: { className?: string }) {
  const router = useRouter();
  const text = useAdminText();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await logOut();
        } catch {
          // Même si Firebase ne répond pas, le cookie local est effacé.
        }
        router.replace(SHOP_SIGN_IN);
        router.refresh();
      }}
      className={
        className ??
        "rounded-lg border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-rose-300 hover:border-rose-300 hover:bg-rose-500/15 disabled:opacity-60"
      }
    >
      {busy ? text("vendeur/deconnexion-cours") : text("vendeur/deconnexion")}
    </button>
  );
}
