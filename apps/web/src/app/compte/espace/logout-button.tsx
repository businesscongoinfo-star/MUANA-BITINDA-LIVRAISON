"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { logOut } from "@/lib/firebase-auth";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

/** Déconnexion : efface le cookie de session puis revient à l'accueil. */
export function LogoutButton({
  locale = "fr",
  className = "rounded-xl border border-line px-3 py-2 text-xs font-medium text-muted transition-colors hover:border-brand hover:text-brand-dark disabled:opacity-50",
}: {
  locale?: Locale;
  className?: string;
}) {
  const t = dictionary(locale).account;
  const router = useRouter();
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
        router.replace("/compte");
        router.refresh();
      }}
      className={className}
    >
      {busy ? t.loggingOut : t.logout}
    </button>
  );
}
