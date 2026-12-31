"use client";

import { useState } from "react";
import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { SignOutTo } from "@/components/shop-account-forms";
import { submitTwoFactorCode, type TwoFactorError } from "@/lib/actions/two-factor";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/**
 * Seconde étape de la connexion du personnel.
 *
 * Affichée **à la place** de la page demandée, sans changer d'adresse : une fois
 * le code accepté, le rechargement montre directement ce qui était voulu.
 */
export function TwoFactorGate() {
  const text = useAdminText();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TwoFactorError | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await submitTwoFactorCode(code).catch(
      () => ({ ok: false, error: "2fa/erreur-autre" }) as const,
    );
    if (result.ok) {
      window.location.reload();
      return;
    }
    setError(result.error);
    setCode("");
    setBusy(false);
  }

  return (
    <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 py-12 sm:py-16">
      <h1 className="text-2xl font-semibold tracking-tight normal-case">{text("2fa/gate-titre")}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">{text("2fa/gate-texte")}</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block">
          <span className={fieldLabel}>{text("2fa/gate-code")}</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            required
            minLength={6}
            maxLength={20}
            className={`${input} text-lg tabular-nums tracking-widest`}
          />
        </label>
        {error && <Notice tone="danger">{text(error)}</Notice>}
        <button type="submit" disabled={busy} className={`${button} w-full`}>
          {busy ? text("2fa/verification") : text("2fa/continuer")}
        </button>
      </form>
      <p className="mt-6 border-t border-line pt-5 text-sm leading-relaxed text-muted">
        {text("2fa/gate-perdu")}
      </p>
      <SignOutTo href="/login?espace=personnel" className={`${ghost} mt-4`}>
        {text("2fa/deconnecter")}
      </SignOutTo>
    </main>
  );
}
