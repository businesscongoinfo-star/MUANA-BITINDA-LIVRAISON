"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { authErrorMessage, sendReset, signIn } from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useSession } from "@/lib/session-context";

/**
 * Connexion **client** depuis la page d'entrée du site.
 *
 * Ce formulaire ne crée pas le compte lui-même : il connecte, ou renvoie vers
 * l'inscription complète de `/compte`, qui demande le téléphone et le pays —
 * deux informations nécessaires pour rattacher les colis déposés au guichet.
 * Dupliquer cette inscription ici créerait deux chemins à maintenir, et un
 * risque réel de compte sans fiche client.
 */
export function ClientLoginForm({ next }: { next: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reset, setReset] = useState(false);

  const target = params.get("next") ?? next;

  useEffect(() => {
    if (!loading && user) router.replace(target);
  }, [loading, user, target, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!isFirebaseConfigured) {
      setError(
        "La connexion n’est pas encore activée sur ce site. Contactez l’agence.",
      );
      return;
    }

    setBusy(true);
    try {
      if (reset) {
        await sendReset(email);
        setNotice(
          "Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d’être envoyé.",
        );
        setReset(false);
        return;
      }
      await signIn(email, password);
      router.replace(target);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-3.5">
      <label className="block text-xs font-medium text-muted">
        Adresse e-mail
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
          placeholder="vous@exemple.com"
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>

      {!reset && (
      <label className="block text-xs font-medium text-muted">
        Mot de passe
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
          minLength={6}
          placeholder="Votre mot de passe"
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>
      )}

      {notice && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs leading-relaxed text-emerald-800"
        >
          {notice}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs leading-relaxed text-rose-800"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
      >
        {busy ? "Un instant…" : reset ? "Envoyer le lien" : "Se connecter"}
      </button>

      <div className="space-y-1.5 pt-1 text-center text-xs text-muted">
        <button
          type="button"
          onClick={() => {
            setReset((value) => !value);
            setError(null);
            setNotice(null);
          }}
          className="block w-full font-medium text-brand hover:underline"
        >
          {reset ? "← Revenir à la connexion" : "Mot de passe oublié ?"}
        </button>
        <p>
          Pas encore de compte ?{" "}
          <Link
            href={`/compte?inscription=1&next=${encodeURIComponent(target)}`}
            className="font-semibold text-brand hover:underline"
          >
            Créer mon compte
          </Link>
        </p>
        <Link href="/suivi" className="block text-[11px] hover:text-foreground">
          Suivre un colis sans compte →
        </Link>
      </div>
    </form>
  );
}
