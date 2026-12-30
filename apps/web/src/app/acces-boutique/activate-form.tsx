"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Locale } from "@mb/shared";
import { button, fieldLabel, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import {
  activateVendorInvite,
  joinVendorTeamWithCode,
  lookupVendorInvite,
  type VendorInvitePreview,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { signIn } from "@/lib/firebase-auth";
import { dictionary } from "@/lib/i18n";
import { SHOP_SIGN_IN } from "@/lib/shop-account";

/**
 * Activation d'un code d'accès d'équipe.
 *
 * Le parcours réel d'une boutique : le propriétaire dicte un code de huit
 * caractères, le collègue le saisit ici, choisit son mot de passe, et arrive
 * sur son tableau de bord. Trois écrans, aucun compte préexistant, aucune
 * intervention de l'opérateur.
 *
 * Le code est vérifié **avant** de demander un mot de passe : on affiche
 * « Bienvenue chez PAULE SHOP » plutôt que de faire saisir deux fois un mot de
 * passe pour apprendre ensuite que le code était expiré.
 */

export function ActivateForm({ locale }: { locale: Locale }) {
  const { login, shopAccount: t } = dictionary(locale);
  const { busy: wait, email } = login;
  const router = useRouter();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<VendorInvitePreview | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const found = await lookupVendorInvite(code.trim().toUpperCase());
      if (!found) {
        setError(t.codeUnknown);
        return;
      }
      setPreview(found);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function activate(event: React.FormEvent) {
    event.preventDefault();
    if (!preview) return;
    setError(null);
    if (password.length < 8) {
      setError(t.needPassword);
      return;
    }
    if (password !== confirm) {
      setError(t.mismatch);
      return;
    }

    setBusy(true);
    try {
      // 1. Le cas normal : personne n'utilise encore cette adresse, on crée le
      //    compte et le code est consommé en une seule opération.
      try {
        await activateVendorInvite({
          code: code.trim().toUpperCase(),
          email: preview.email,
          password,
          fullName: preview.fullName || undefined,
        });
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (!/existe déjà/i.test(message)) throw cause;

        // 2. Un compte existe déjà avec cette adresse (cliente, ancienne
        //    employée). On ne crée pas de doublon : le mot de passe saisi doit
        //    être celui de ce compte, on se connecte pour le prouver, puis on
        //    rattache l'identité de la session à l'équipe.
        await signIn(preview.email, password);
        const token = await currentIdToken();
        if (!token) throw new Error("Connexion impossible : réessayez.");
        await joinVendorTeamWithCode(code.trim().toUpperCase(), { token });
      }

      // Session ouverte : le nouveau membre arrive sur son tableau de bord.
      if (!(await currentIdToken())) {
        await signIn(preview.email, password);
      }
      router.replace("/fournisseur");
      router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(
        /auth\/wrong-password|auth\/invalid-credential|auth\/invalid-login/i.test(message)
          ? t.existing
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  if (!preview) {
    return (
      <div className="max-w-xl">
        <form onSubmit={check} className="space-y-4">
          <label className="block">
            <span className={fieldLabel}>{t.code}</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              required
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
              placeholder="ABCD2345"
              className={`${input} font-mono text-lg font-semibold tracking-[0.2em]`}
            />
          </label>
          {error && <Notice tone="danger">{error}</Notice>}
          <button
            type="submit"
            disabled={busy || code.trim().length < 6}
            className={`${button} w-full`}
          >
            {busy ? wait : t.codeCheck}
          </button>
        </form>
        <div className="mt-6 space-y-2 border-t border-line pt-5 text-[15px] text-muted">
          <p>{t.noCode}</p>
          <p>
            {t.haveAccount}{" "}
            <Link
              href={SHOP_SIGN_IN}
              className="font-medium text-brand underline-offset-4 hover:underline"
            >
              {t.goSignIn}
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const role =
    preview.role === "MANAGER"
      ? t.roleManager
      : preview.role === "PREPARER"
        ? t.rolePreparer
        : t.roleSupport;

  return (
    <form onSubmit={activate} className="max-w-xl space-y-4">
      <Notice tone="ok">
        {t.joinAs.replace("{shop}", preview.shopName ?? t.theShop).replace("{role}", role)}
      </Notice>
      <label className="block">
        <span className={fieldLabel}>{email}</span>
        <input value={preview.email} readOnly className={`${input} text-muted`} />
      </label>
      <label className="block">
        <span className={fieldLabel}>{t.newPassword}</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
          className={input}
        />
        <span className="mt-1 block text-sm text-muted">{t.passwordHint}</span>
      </label>
      <label className="block">
        <span className={fieldLabel}>{t.confirmPassword}</span>
        <input
          type="password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
          className={input}
        />
      </label>
      {error && <Notice tone="danger">{error}</Notice>}
      <button type="submit" disabled={busy} className={`${button} w-full`}>
        {busy ? wait : t.join}
      </button>
      <button
        type="button"
        onClick={() => {
          setPreview(null);
          setPassword("");
          setConfirm("");
          setError(null);
        }}
        className="min-h-11 text-sm font-medium text-muted underline-offset-4 hover:underline"
      >
        {t.otherCode}
      </button>
    </form>
  );
}
