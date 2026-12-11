"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  activateVendorInvite,
  joinVendorTeamWithCode,
  lookupVendorInvite,
  type VendorInvitePreview,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { signIn } from "@/lib/firebase-auth";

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

const input =
  "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function ActivateForm() {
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
        setError("Code inconnu ou expiré. Demandez un nouveau code au responsable de la boutique.");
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
      setError("Choisissez un mot de passe de 8 caractères minimum.");
      return;
    }
    if (password !== confirm) {
      setError("Les deux mots de passe ne sont pas identiques.");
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
          ? "Un compte existe déjà avec cet e-mail : saisissez son mot de passe habituel, ou connectez-vous puis revenez ici avec votre code."
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  if (!preview) {
    return (
      <form onSubmit={check} className="rounded-2xl border border-line bg-white p-4 shadow-sm">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Code d’accès</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            required
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            placeholder="ABCD2345"
            className={`${input} text-center font-mono text-lg font-bold tracking-[0.3em]`}
          />
        </label>
        <button
          type="submit"
          disabled={busy || code.trim().length < 6}
          className="mt-3 w-full rounded-lg bg-brand px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Vérification…" : "Continuer"}
        </button>
        {error && <p className="mt-2 text-[12px] text-rose-700">{error}</p>}
        <p className="mt-3 text-center text-[11px] text-muted">
          Pas de code ?{" "}
          <Link href="/fournisseur" className="font-medium text-brand hover:underline">
            Demandez-en un au responsable de la boutique
          </Link>
          .
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={activate} className="space-y-3 rounded-2xl border border-line bg-white p-4 shadow-sm">
      <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-900">
        <p className="font-semibold">
          Bienvenue{preview.fullName ? `, ${preview.fullName}` : ""} !
        </p>
        <p>
          Vous rejoignez <strong>{preview.shopName ?? "la boutique"}</strong> en tant que{" "}
          {preview.role === "MANAGER"
            ? "responsable"
            : preview.role === "PREPARER"
              ? "préparateur"
              : "support"}
          .
        </p>
      </div>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Votre e-mail</span>
        <input value={preview.email} readOnly className={`${input} bg-slate-50 text-muted`} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Choisissez un mot de passe</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Confirmez le mot de passe</span>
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
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-brand px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {busy ? "Création du compte…" : "Ouvrir mon espace"}
      </button>
      {error && <p className="text-[12px] text-rose-700">{error}</p>}
      <button
        type="button"
        onClick={() => {
          setPreview(null);
          setPassword("");
          setConfirm("");
        }}
        className="w-full text-[11px] font-medium text-muted hover:underline"
      >
        Utiliser un autre code
      </button>
    </form>
  );
}
