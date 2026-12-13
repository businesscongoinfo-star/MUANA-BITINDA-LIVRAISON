"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logOut } from "@/lib/firebase-auth";
import { useSession } from "@/lib/session-context";
import { currentIdToken } from "@/lib/auth-token";
import { getProfile, type Profile } from "@/lib/api";
import { IconPerson } from "./icons";
import { dictionary } from "@/lib/i18n";
import { LOCALE_TAGS, type Locale } from "@mb/shared";

const MARQUE = "/brand/marque.svg";

/**
 * Bouton de compte affiché dans l'en-tête.
 *
 * - Sans session : mène à `/login`.
 * - Avec session : montre le nom, le rôle et les actions (espace admin, suivi,
 *   déconnexion).
 */
export function AccountMenu({ locale = "fr" }: { locale?: Locale }) {
  const { user, loading, configured } = useSession();
  const t = dictionary(locale).account;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Ferme le menu au clic extérieur.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // Rôle et permissions réels, lus auprès de l'API dès l'ouverture du menu.
  useEffect(() => {
    if (!open || !user || profile) return;
    let cancelled = false;
    void (async () => {
      const token = await currentIdToken();
      if (!token || cancelled) return;
      try {
        const me = await getProfile({ token });
        if (!cancelled) setProfile(me);
      } catch {
        // Affichage seulement : l'API reste la source de vérité.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, user, profile]);

  if (loading) {
    /*
     * Le squelette a exactement la taille du lien « Connexion » : sans cela,
     * son apparition puis sa disparition décalaient la barre (et faisaient
     * déborder le bouton de menu sur un écran de 320 px).
     */
    return (
      <span
        aria-hidden
        className="h-9 w-[76px] animate-pulse rounded-lg border border-line bg-black/[0.04]"
      />
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        aria-label={t.login}
        title={t.login}
        className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-2 text-xs font-semibold text-foreground transition-colors hover:border-brand hover:text-brand-dark min-[400px]:px-3"
      >
        <IconPerson className="size-4 min-[400px]:hidden" />
        <span className="hidden min-[400px]:inline">{t.login}</span>
      </Link>
    );
  }

  const label = profile?.fullName ?? user.displayName ?? user.email ?? t.myAccount;
  const initials = label
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={t.myAccount}
        className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5 text-xs font-medium transition-colors hover:border-brand"
      >
        <span className="grid size-7 place-items-center overflow-hidden rounded-full bg-brand/10 text-[11px] font-bold text-brand-dark">
          {initials || <Image src={MARQUE} alt="" width={18} height={18} />}
        </span>
        {/*
         * Le nom n'est plus écrit dans la barre : même tronqué, un nom long
         * suffisait à faire déborder l'en-tête entre 1024 et 1280 px. Les
         * initiales suffisent à reconnaître son compte, et le nom complet
         * reste en tête du menu déroulant.
         */}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-lg shadow-black/5">
          <div className="border-b border-line px-3.5 py-3">
            <p className="truncate text-sm font-semibold">{label}</p>
            <p className="truncate text-[11px] text-muted">{user.email}</p>
            {profile && (
              <span className="mt-1.5 inline-flex rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
                {profile.role}
              </span>
            )}
          </div>

          <nav className="p-1.5">
            <Link
              href="/compte/espace"
              className="block rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-black/[0.04] hover:text-foreground"
            >
              {t.mySpace}
            </Link>
            <Link
              href="/compte/espace/messages"
              className="block rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-black/[0.04] hover:text-foreground"
            >
              {t.shopMessages}
            </Link>
            <Link
              href="/fournisseur"
              className="block rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-black/[0.04] hover:text-foreground"
            >
              {t.shopSpace}
            </Link>
            <Link
              href="/admin"
              className="block rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-black/[0.04] hover:text-foreground"
            >
              {t.admin}
            </Link>
            <Link
              href="/suivi"
              className="block rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-black/[0.04] hover:text-foreground"
            >
              {t.track}
            </Link>
            {!configured && (
              <p className="px-3 py-2 text-[11px] text-amber-800">
                {t.firebaseMissing}
              </p>
            )}
            <button
              type="button"
              disabled={leaving}
              onClick={async () => {
                setLeaving(true);
                try {
                  await logOut();
                  setOpen(false);
                  router.replace("/");
                  router.refresh();
                } finally {
                  setLeaving(false);
                }
              }}
              className="mt-1 block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50"
            >
              {leaving ? t.loggingOut : t.logout}
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
