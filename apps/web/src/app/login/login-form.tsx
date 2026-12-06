"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { authErrorMessage, sendReset, signIn, signUp } from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useSession } from "@/lib/session-context";

type Mode = "signin" | "signup" | "reset";

const TITLES: Record<Mode, string> = {
  signin: "Se connecter",
  signup: "Créer un compte",
  reset: "Mot de passe oublié",
};

const ACTIONS: Record<Mode, string> = {
  signin: "Se connecter",
  signup: "Créer mon compte",
  reset: "Envoyer le lien",
};

const inputClass =
  "mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25";

export function LoginForm() {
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
      setError(
        "Firebase n’est pas configuré : la clé NEXT_PUBLIC_FIREBASE_API_KEY est manquante.",
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === "reset") {
        await sendReset(email);
        setNotice(
          "Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d’être envoyé.",
        );
        setMode("signin");
        return;
      }

      if (mode === "signup") {
        if (!fullName.trim()) {
          setError("Indiquez votre nom complet.");
          return;
        }
        await signUp(email, password, fullName);
      } else {
        await signIn(email, password);
      }

      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      {!isFirebaseConfigured && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
          Authentification non configurée : renseignez{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_API_KEY</code> (console
          Firebase → Paramètres du projet → Vos applications).
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        {mode === "signup" && (
          <label className="block text-xs font-medium text-muted">
            Nom complet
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
          Adresse e-mail
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            placeholder="vous@muana-bitinda.com"
            className={inputClass}
          />
        </label>

        {mode !== "reset" && (
          <label className="block text-xs font-medium text-muted">
            Mot de passe
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
              minLength={6}
              placeholder="6 caractères minimum"
              className={inputClass}
            />
          </label>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-800"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800"
          >
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Un instant…" : ACTIONS[mode]}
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
            ← Revenir à la connexion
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
              Mot de passe oublié ?
            </button>
            <p>
              Pas encore de compte ?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className="font-semibold text-brand hover:underline"
              >
                Créer un compte
              </button>
            </p>
            <p className="pt-1 text-[11px] leading-relaxed">
              Le premier compte créé sur le projet devient administrateur.
            </p>
          </>
        )}

        {mode === "reset" && (
          <p className="text-[11px] leading-relaxed">
            Saisissez l&apos;adresse de votre compte : un lien de
            réinitialisation vous sera envoyé.
          </p>
        )}
      </div>

      <p className="mt-5 border-t border-line pt-4 text-center text-[11px] text-muted">
        {TITLES[mode]} ·{" "}
        <Link href="/" className="hover:text-foreground">
          retour au site
        </Link>
      </p>
    </div>
  );
}
