"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Locale } from "@mb/shared";
import { button, fieldLabel, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { authErrorMessage, logOut, sendReset, signIn, signUp } from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";
import { dictionary } from "@/lib/i18n";
import { useSession } from "@/lib/session-context";
import { SHOP_OPEN, SHOP_SIGN_IN } from "@/lib/shop-account";

const link = "font-medium text-brand underline-offset-4 hover:underline";

function errorCode(cause: unknown): string {
  return typeof cause === "object" && cause !== null && "code" in cause
    ? String((cause as { code: unknown }).code)
    : "";
}

/** Connexion d'une boutique (propriétaire ou équipe). */
export function ShopSignInForm({ next, locale }: { next: string; locale: Locale }) {
  const { login: t, shopAccount: s } = dictionary(locale);
  const router = useRouter();
  const { user, loading } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Déjà connecté : l'espace boutique décide de la suite.
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!isFirebaseConfigured) {
      setError(t.notConfigured);
      return;
    }
    setBusy(true);
    try {
      if (reset) {
        await sendReset(email);
        setNotice(t.resetSent);
        setReset(false);
        return;
      }
      await signIn(email, password);
      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className={fieldLabel}>{t.email}</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            className={input}
          />
        </label>
        {!reset && (
          <label className="block">
            <span className={fieldLabel}>{t.password}</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className={input}
            />
          </label>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        {notice && <Notice tone="ok">{notice}</Notice>}
        <button type="submit" disabled={busy} className={`${button} w-full`}>
          {busy ? t.busy : reset ? t.sendLink : s.signIn}
        </button>
        <button
          type="button"
          onClick={() => {
            setReset((value) => !value);
            setError(null);
            setNotice(null);
          }}
          className={`min-h-11 text-sm ${link}`}
        >
          {reset ? t.backToSignIn : t.forgotQuestion}
        </button>
      </form>

      <ul className="mt-4 space-y-2 border-t border-line pt-5 text-[15px] text-muted">
        <li>
          {s.noShop} <Link href={SHOP_OPEN} className={link}>{s.goOpen}</Link>
        </li>
        <li>
          {s.teamCode} <Link href="/acces-boutique" className={link}>{s.goCode}</Link>
        </li>
        <li>
          {s.isClient} <Link href="/login" className={link}>{s.goClient}</Link>
        </li>
      </ul>
    </div>
  );
}

/** Première étape : le compte vendeur. La page affiche ensuite la seconde. */
export function ShopSignUpForm({ locale }: { locale: Locale }) {
  const { login: t, shopAccount: s } = dictionary(locale);
  const router = useRouter();
  const { user, loading } = useSession();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Session retrouvée après le chargement : le serveur passe à l'étape 2.
  // Pendant la création, on attend que le nom soit enregistré sur le compte.
  useEffect(() => {
    if (!loading && user && !busy) router.refresh();
  }, [loading, user, busy, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!isFirebaseConfigured) {
      setError(t.notConfigured);
      return;
    }
    if (password.length < 8) {
      setError(s.needPassword);
      return;
    }
    setBusy(true);
    try {
      await signUp(email, password, fullName);
      router.refresh();
    } catch (cause) {
      setError(
        errorCode(cause) === "auth/email-already-in-use"
          ? s.emailTaken
          : authErrorMessage(cause, locale),
      );
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className={fieldLabel}>{s.owner}</span>
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            className={input}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>{t.email}</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            maxLength={160}
            className={input}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>{t.password}</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            aria-describedby="shop-password-hint"
            className={input}
          />
          <span id="shop-password-hint" className="mt-1.5 block text-[13px] text-muted">
            {s.passwordHint}
          </span>
        </label>
        {error && <Notice tone="danger">{error}</Notice>}
        <button type="submit" disabled={busy} className={`${button} w-full`}>
          {busy ? t.busy : s.create}
        </button>
      </form>

      <ul className="mt-6 space-y-2 border-t border-line pt-5 text-[15px] text-muted">
        <li>
          {s.haveShop} <Link href={SHOP_SIGN_IN} className={link}>{s.goSignIn}</Link>
        </li>
        <li>
          {s.teamCode} <Link href="/acces-boutique" className={link}>{s.goCode}</Link>
        </li>
      </ul>
    </div>
  );
}

/** Déconnexion franche, puis la page demandée. */
export function SignOutTo({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        // Même si Firebase ne répond pas, le cookie local est effacé.
        await logOut().catch(() => undefined);
        router.replace(href);
        router.refresh();
      }}
      className={className ?? `min-h-11 text-sm ${link}`}
    >
      {children}
    </button>
  );
}
