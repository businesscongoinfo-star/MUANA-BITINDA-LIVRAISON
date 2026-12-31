"use client";

import { useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import {
  confirmTwoFactor,
  startTwoFactor,
  stopTwoFactor,
  type TwoFactorError,
  type TwoFactorResult,
} from "@/lib/actions/two-factor";
import type { TwoFactorSetup, TwoFactorStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/** Double authentification du compte connecté : l'activer, garder ses codes, la couper. */
export function TwoFactorCard({ status }: { status: TwoFactorStatus }) {
  const text = useAdminText();
  const [enabled, setEnabled] = useState(status.enabled);
  const [left, setLeft] = useState(status.recoveryLeft);
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [closing, setClosing] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TwoFactorError | null>(null);

  async function run<T>(call: () => Promise<TwoFactorResult<T>>, done: (value: T) => void) {
    setBusy(true);
    setError(null);
    const result = await call().catch(
      () => ({ ok: false, error: "2fa/erreur-autre" }) as const,
    );
    setBusy(false);
    setCode("");
    if (result.ok) done(result.value);
    else setError(result.error);
  }

  const leave = () => {
    setSetup(null);
    setClosing(false);
    setCode("");
    setError(null);
  };

  const codeField = (label: string) => (
    <label className="block max-w-xs">
      <span className={fieldLabel}>{label}</span>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        autoComplete="one-time-code"
        spellCheck={false}
        required
        minLength={6}
        maxLength={20}
        className={`${input} text-lg tabular-nums tracking-widest`}
      />
    </label>
  );

  return (
    <section id="double-authentification" className={`${card} scroll-mt-20 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={cardTitle}>{text("2fa/titre")}</h2>
        <span className={`text-sm font-medium ${enabled ? "text-ok" : "text-warn"}`}>
          {enabled ? text("2fa/active") : text("2fa/inactive")}
        </span>
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{text("2fa/texte")}</p>
      {error && <div className="mt-4"><Notice tone="danger">{text(error)}</Notice></div>}

      {recovery ? (
        <div className="mt-5">
          <h3 className="text-[15px] font-semibold">{text("2fa/secours-titre")}</h3>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{text("2fa/secours-texte")}</p>
          <ul className="mt-3 grid max-w-md grid-cols-2 gap-x-6 gap-y-2 rounded-lg bg-surface-2 p-4 font-mono text-[15px]">
            {recovery.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => setRecovery(null)}>
              {text("2fa/secours-ok")}
            </button>
            <CopyButton value={recovery.join("\n")} />
          </div>
        </div>
      ) : setup ? (
        <form
          className="mt-5"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => confirmTwoFactor(code), (value) => {
              setSetup(null);
              setEnabled(true);
              setLeft(value.recoveryCodes.length);
              setRecovery(value.recoveryCodes);
            });
          }}
        >
          <ol className="max-w-2xl list-decimal space-y-5 pl-5 text-[15px]">
            <li>{text("2fa/etape-1")}</li>
            <li>
              {text("2fa/etape-2")}
              {/* Marge blanche de 4 modules : sans elle, l'appareil ne lit pas le code. */}
              <svg
                role="img"
                aria-label="QR code"
                viewBox={`-4 -4 ${setup.qr.size + 8} ${setup.qr.size + 8}`}
                shapeRendering="crispEdges"
                className="mt-3 block size-52 rounded-lg bg-white"
              >
                <path d={setup.qr.path} fill="#000" />
              </svg>
              <p className="mt-3 text-sm text-muted">{text("2fa/cle")}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all font-mono text-sm">
                  {setup.secret.match(/.{1,4}/g)?.join(" ")}
                </code>
                <CopyButton value={setup.secret} />
              </div>
            </li>
            <li>
              {text("2fa/etape-3")}
              <div className="mt-2">{codeField(text("2fa/code"))}</div>
            </li>
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>
              {busy ? text("2fa/verification") : text("2fa/confirmer")}
            </button>
            <button type="button" onClick={leave} className={ghost}>{text("2fa/annuler")}</button>
          </div>
        </form>
      ) : enabled ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-muted">
            {text("2fa/reste").replace("{count}", String(left))}{" "}
            {left < 3 && text("2fa/reste-peu")}
          </p>
          {closing ? (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => stopTwoFactor(code), () => {
                  setEnabled(false);
                  setClosing(false);
                });
              }}
            >
              <p className="text-sm">{text("2fa/couper-texte")}</p>
              {codeField(text("2fa/gate-code"))}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={`${ghost} text-danger`}>
                  {busy ? text("2fa/verification") : text("2fa/couper")}
                </button>
                <button type="button" onClick={leave} className={ghost}>{text("2fa/annuler")}</button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setClosing(true)} className={ghost}>
              {text("2fa/couper")}
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(startTwoFactor, setSetup)}
          className={`${button} mt-4`}
        >
          {busy ? text("2fa/preparation") : text("2fa/activer")}
        </button>
      )}
    </section>
  );
}

function CopyButton({ value }: { value: string }) {
  const text = useAdminText();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={ghost}
      onClick={() =>
        void navigator.clipboard.writeText(value).then(
          () => setDone(true),
          () => undefined,
        )
      }
    >
      <span aria-live="polite">{done ? text("2fa/copie") : text("2fa/copier")}</span>
    </button>
  );
}
