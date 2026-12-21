"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { authErrorMessage, sendReset, signIn, signUp } from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useSession } from "@/lib/session-context";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

type Mode = "signin" | "signup" | "reset";

const inputClass =
  "mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Connexion du **personnel** (agents, agences, administration).
 *
 * Tous les libellés viennent du dictionnaire de la vitrine : la page reste la
 * même pour tout le monde, seule la langue change.
 */
export function LoginForm({ locale = "fr" }: { locale?: Locale }) {
  const t = dictionary(locale).login;
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading } = useSession();

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const titles: Record<Mode, string> = {
    signin: t.signIn,
    signup: t.createAccount,
    reset: t.forgot,
  };

  /** Page de destination après connexion (interne uniquement). */
  const next = (() => {
    const raw = params.get("next") ?? "/admin";
    return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/admin";
  })();

  // Déjà connecté : on ne montre pas le formulaire.
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!isFirebaseConfigured) {
      setError(t.firebaseMissingConfig);
      return;
    }

    setBusy(true);
    try {
      if (mode === "reset") {
        await sendReset(email);
        setNotice(t.resetSent);
        setMode("signin");
        return;
      }

      if (mode === "signup") {
        if (!fullName.trim()) {
          setError(t.needName);
          return;
        }
        await signUp(email, password, fullName);
      } else {
        await signIn(email, password);
      }

      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      {!isFirebaseConfigured && (
        <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/15 p-3 text-[11px] leading-relaxed text-amber-200">
          {t.configWarningLead}{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_API_KEY</code>{" "}
          {t.configWarningTail}
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        {mode === "signup" && (
          <label className="block text-xs font-medium text-muted">
            {t.fullName}
            <input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              autoComplete="name"
              required
              placeholder="Sarah Ilunga"
              className={inputClass}
            />
          </label>
        )}

        <label className="block text-xs font-medium text-muted">
          {t.email}
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="vous@exemple.com"
            className={inputClass}
          />
        </label>

        {mode !== "reset" && (
          <label className="block text-xs font-medium text-muted">
            {t.password}
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
              minLength={6}
              placeholder={t.passwordPlaceholderShort}
              className={inputClass}
            />
          </label>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/15 p-3 text-xs leading-relaxed text-rose-300"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 p-3 text-xs leading-relaxed text-emerald-300"
          >
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {busy
            ? t.busy
            : mode === "signup"
              ? t.createAccount
              : mode === "reset"
                ? t.sendLink
                : t.signIn}
        </button>
      </form>

      <div className="mt-4 space-y-2 text-center text-xs text-muted">
        {mode !== "signin" && (
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
              setNotice(null);
            }}
            className="font-medium text-brand hover:underline"
          >
            {t.backToSignIn}
          </button>
        )}

        {mode === "signin" && (
          <>
            <button
              type="button"
              onClick={() => {
                setMode("reset");
                setError(null);
              }}
              className="block w-full font-medium text-brand hover:underline"
            >
              {t.forgotQuestion}
            </button>
            <p>
              {t.noAccount}{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className="font-semibold text-brand hover:underline"
              >
                {t.createAccount}
              </button>
            </p>
            <p className="pt-1 text-[11px] leading-relaxed">{t.firstAccount}</p>
          </>
        )}

        {mode === "reset" && (
          <p className="text-[11px] leading-relaxed">{t.resetHelp}</p>
        )}
      </div>

      <p className="mt-5 border-t border-line pt-4 text-center text-[11px] text-muted">
        {titles[mode]} ·{" "}
        <Link href="/" className="hover:text-foreground">
          {t.backToSite}
        </Link>
      </p>
    </div>
  );
}
