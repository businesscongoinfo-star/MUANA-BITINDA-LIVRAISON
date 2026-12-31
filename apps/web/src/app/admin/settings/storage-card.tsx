"use client";

import { useState } from "react";
import { ApiError, configureStorage, getStorageStatus } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

type Status = {
  configured: boolean;
  bucket: string | null;
  maxBytes: number;
};

/**
 * Activation du stockage des photos, depuis l'écran d'administration.
 *
 * Constat de départ : le guichet voyait « Envoi de la photo impossible » alors
 * que la photo était bonne. La cause n'était pas le téléphone mais le serveur :
 * Firebase Storage n'était pas activé, et l'API répondait 503.
 *
 * Ici, l'administrateur peut :
 *  - voir si le stockage est prêt, et quel bucket est utilisé ;
 *  - indiquer le nom exact du bucket créé dans la console Firebase ;
 *  - le **tester** avant de l'enregistrer — un bucket mal orthographié
 *    produirait des envois qui échouent sans explication.
 *
 * L'enregistrement s'applique immédiatement, sans redéploiement : c'est ce qui
 * distingue une panne qu'on peut réparer d'une attente de mise en ligne.
 */
export function StorageCard() {
  const text = useAdminText();
  const [status, setStatus] = useState<Status | null>(null);
  const [bucket, setBucket] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const token = await currentIdToken();
    if (!token) return;
    const next = await getStorageStatus({ token });
    setStatus(next);
    setBucket(next.bucket ?? "");
  }

  async function save(clear = false) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const token = await currentIdToken();
      if (!token) {
        setError(text("settings/session-expiree-reconnectez-vous"));
        return;
      }
      const result = await configureStorage(
        clear ? { bucket: null } : { bucket, verify: true },
        { token },
      );
      setMessage(result.message);
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : text("settings/enregistrement-impossible-verifiez-la-connexion"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("settings/photos-et-pieces-jointes")}</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        {text("settings/les-photos-de-colis-et-les-pieces-jointes-son")}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void refresh()}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:border-brand/40"
        >
          {text("settings/verifier-letat")}
        </button>
        {status && (
          <span
            className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${
              status.configured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-200"
            }`}
          >
            {status.configured ? "Stockage actif" : "Stockage inactif"}
          </span>
        )}
        {status?.bucket && (
          <code className="rounded bg-background px-2 py-0.5 text-[13px]">
            {status.bucket}
          </code>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block text-xs font-medium text-muted">
          Bucket Firebase Storage
          <input
            value={bucket}
            onChange={(event) => setBucket(event.target.value)}
            placeholder="mon-projet.firebasestorage.app"
            className="mt-1 h-10 w-72 max-w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </label>
        <button
          type="button"
          disabled={busy || !bucket.trim()}
          onClick={() => void save()}
          className="h-10 rounded-lg bg-brand px-3 text-xs font-semibold hover:bg-brand-dark disabled:opacity-50"
        >
          {busy ? text("settings/verification") : text("settings/tester-et-enregistrer")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(true)}
          className="h-10 rounded-lg border border-line px-3 text-xs font-medium hover:border-brand/40 disabled:opacity-50"
        >
          {text("settings/revenir-au-reglage-du-serveur")}
        </button>
      </div>

      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        {text("settings/ou-trouver")} <strong>Storage</strong>{" "}
        {text("settings/ou-trouver-suite")} <code>.firebasestorage.app</code>{" "}
        {text("settings/ou")} <code>.appspot.com</code>{" "}
        {text("settings/ou-trouver-fin")}
      </p>

      {message && <p className="mt-2 text-[13px] text-emerald-300">{message}</p>}
      {error && <p role="alert" className="mt-2 text-[13px] text-red-700">{error}</p>}
    </section>
  );
}
