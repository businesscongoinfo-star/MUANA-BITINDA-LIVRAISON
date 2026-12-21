"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, claimShopOrder } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/**
 * Rattacher une commande passée **avant** la création du compte.
 *
 * Deux champs, ceux du reçu : la référence (`CMD-2026-000004`) et les quatre
 * derniers chiffres du téléphone saisi à la commande. C'est le seul chemin
 * pour retrouver une commande faite avec une autre adresse e-mail, ou au
 * guichet sous un autre numéro.
 *
 * Le serveur ne dit jamais lequel des deux est faux : un message unique
 * « introuvable », sinon une référence devinée suffirait à confirmer qu'une
 * commande existe.
 */
export function ClaimOrderForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const token = await currentIdToken();
      if (!token) throw new Error("Session expirée : reconnectez-vous.");
      const claimed = await claimShopOrder(
        { reference: reference.trim(), phone: phone.trim() },
        { token },
      );
      setDone(claimed.reference);
      setReference("");
      setPhone("");
      // La liste est rendue côté serveur : on la rafraîchit pour voir la
      // commande rattachée sans changer de page.
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : "Rattachement impossible pour le moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <p className="mt-3 text-[11px] text-muted">
        Commandé avant la création de votre compte ?{" "}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="font-medium text-brand hover:underline"
        >
          Rattacher une ancienne commande
        </button>
        {done && (
          <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
            {done} ajoutée ✓
          </span>
        )}
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="mt-3 rounded-xl border border-line bg-surface p-3"
    >
      <p className="text-[12px] font-semibold">Rattacher une ancienne commande</p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
        Indiquez la référence du reçu et les 4 derniers chiffres du téléphone
        utilisé pour la commande. Elle apparaîtra ensuite dans votre historique.
      </p>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted">
            Référence
          </span>
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="CMD-2026-000004"
            required
            className="h-9 w-full rounded-lg border border-line bg-background px-2.5 font-mono text-xs"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-muted">
            4 derniers chiffres du téléphone
          </span>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="numeric"
            placeholder="0021"
            required
            className="h-9 w-full rounded-lg border border-line bg-background px-2.5 text-xs"
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-[11px] text-rose-300">
          {error}
        </p>
      )}
      {done && (
        <p className="mt-2 text-[11px] font-medium text-emerald-300">
          Commande {done} rattachée à votre compte.
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Vérification…" : "Rattacher"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="rounded-lg border border-line px-3 py-1.5 text-[11px] font-medium text-muted"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
