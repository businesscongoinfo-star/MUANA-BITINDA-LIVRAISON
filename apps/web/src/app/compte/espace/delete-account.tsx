"use client";

import { useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { getFirebaseAuth } from "@/lib/firebase";
import { authErrorMessage, logOut, setSessionCookie } from "@/lib/firebase-auth";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";
import { removeAccount } from "./actions";

/**
 * Suppression du compte par son titulaire.
 *
 * Le mot de passe est redemandé, et l'API exige une connexion de moins de cinq
 * minutes : un téléphone laissé déverrouillé ne suffit pas à tout effacer.
 */
export function DeleteAccount({ locale }: { locale: Locale }) {
  const t = dictionary(locale).clientSpace.deletion;
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user?.email) return setError(t.session);
      try {
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email, password),
        );
      } catch (cause) {
        const code = String((cause as { code?: unknown })?.code ?? "");
        return setError(
          code === "auth/wrong-password" || code === "auth/invalid-credential"
            ? t.wrongPassword
            : authErrorMessage(cause, locale),
        );
      }
      // Le jeton neuf porte l'heure de cette confirmation : c'est ce que l'API lit.
      setSessionCookie(await user.getIdToken(true));
      const result = await removeAccount();
      if (!result.ok) return setError((result.code && t.reasons[result.code]) || t.failed);
      await logOut().catch(() => undefined);
      window.location.replace("/compte?supprime=1");
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-8 rounded-xl border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-5 py-3 text-sm font-medium">{t.title}</summary>
      <form onSubmit={submit} className="space-y-4 border-t border-line p-5">
        <div className="max-w-2xl space-y-2 text-sm leading-relaxed text-muted">
          <p>{t.intro}</p>
          <p>{t.kept}</p>
        </div>
        <label className="block max-w-sm">
          <span className={fieldLabel}>{t.password}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className={input}
          />
        </label>
        {error && <Notice tone="danger">{error}</Notice>}
        <button type="submit" disabled={busy} className={`${ghost} text-danger`}>
          {busy ? t.busy : t.action}
        </button>
      </form>
    </details>
  );
}
