"use client";

import { useState } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { authErrorMessage } from "@/lib/firebase-auth";
import type { Locale } from "@mb/shared";

/**
 * Changer son mot de passe, depuis l'espace fournisseur.
 *
 * Un fournisseur s'inscrit avec son propre mot de passe ; il n'y a donc pas de
 * mot de passe « généré » à lui transmettre. En revanche, il ne pouvait nulle
 * part le changer : un commerçant qui soupçonnait une fuite devait écrire au
 * support pour faire réinitialiser son compte.
 *
 * Firebase exige une authentification récente pour changer un mot de passe :
 * on redemande l'ancien. C'est aussi la meilleure protection — un poste laissé
 * ouvert ne suffit pas à s'approprier le compte.
 */
export function PasswordCard({ locale }: { locale: Locale }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setOk(null);

    if (next.length < 8) {
      setError("Le nouveau mot de passe doit compter au moins 8 caractères.");
      return;
    }
    if (next !== confirm) {
      setError("Les deux saisies du nouveau mot de passe ne correspondent pas.");
      return;
    }

    const auth = getFirebaseAuth();
    const user: User | null = auth?.currentUser ?? null;
    if (!auth || !user || !user.email) {
      setError("Votre session a expiré : reconnectez-vous pour changer de mot de passe.");
      return;
    }

    setBusy(true);
    try {
      // Réauthentification explicite : `updatePassword` échoue sinon sur une
      // session un peu ancienne, avec un message Firebase peu parlant.
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, current),
      );
      await updatePassword(user, next);
      setOk("Mot de passe modifié. Gardez-le en lieu sûr : il ne peut plus être affiché.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (cause) {
      const code =
        typeof cause === "object" && cause !== null && "code" in cause
          ? String((cause as { code: unknown }).code)
          : "";
      setError(
        code === "auth/wrong-password" || code === "auth/invalid-credential"
          ? "L'ancien mot de passe est incorrect."
          : code === "auth/weak-password"
            ? "Ce mot de passe est trop simple : 8 caractères au minimum."
            : authErrorMessage(cause, locale),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-2 border-t border-line p-4 sm:grid-cols-3">
      <p className="text-sm font-semibold sm:col-span-3">Mot de passe</p>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">Mot de passe actuel</span>
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">Nouveau mot de passe</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">Confirmer</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>
      <div className="flex items-end sm:col-span-1">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Modification…" : "Changer le mot de passe"}
        </button>
      </div>
      <p className="text-[11px] text-muted sm:col-span-2">
        Votre mot de passe n&apos;est connu que de vous : personne dans
        l&apos;entreprise ne peut le lire ni vous le redonner. En cas d&apos;oubli,
        utilisez « Mot de passe oublié » sur l&apos;écran de connexion.
      </p>
      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700 sm:col-span-3">
          {error}
        </p>
      )}
      {ok && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800 sm:col-span-3">
          {ok}
        </p>
      )}
    </form>
  );
}
