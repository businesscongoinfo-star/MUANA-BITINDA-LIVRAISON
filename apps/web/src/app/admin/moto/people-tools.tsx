"use client";

import { useState, type ReactNode } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";

type Created = { email: string; initialPassword: string | null; accountCreated?: boolean };

/** Identifiants à transmettre : le mot de passe ne s'affiche qu'une fois. */
export function Access({ created, onClose }: { created: Created; onClose: () => void }) {
  const { t } = useMoto();
  return (
    <div role="status" className="rounded-xl border border-brand bg-brand-soft p-5">
      <p className="text-[15px] font-semibold">{t(created.initialPassword ? "access-ready" : "access-known")}</p>
      <dl className="mt-3 space-y-1 text-[15px]">
        <div className="flex flex-wrap gap-x-3"><dt className="text-muted">{t("email")}</dt><dd className="select-all font-medium">{created.email}</dd></div>
        {created.initialPassword && (
          <div className="flex flex-wrap gap-x-3"><dt className="text-muted">{t("password")}</dt><dd className="select-all font-mono font-semibold">{created.initialPassword}</dd></div>
        )}
      </dl>
      <p className="mt-3 text-sm text-muted">{t(created.initialPassword ? "access-once" : "access-known-text")}</p>
      <button type="button" onClick={onClose} className={`${ghost} mt-3`}>{t("understood")}</button>
    </div>
  );
}

/** Formulaire replié : ajouter, puis transmettre les accès. */
export function AddPerson({ path, label, children, read }: {
  path: string;
  label: string;
  children: ReactNode;
  read: (form: FormData) => Record<string, unknown>;
}) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  return (
    <div className="space-y-4">
      {created && <Access created={created} onClose={() => setCreated(null)} />}
      {open ? (
        <form
          className={`${card} p-5`}
          onSubmit={async (event) => {
            event.preventDefault();
            const answer = await send<Created>(path, { body: read(new FormData(event.currentTarget)) });
            if (!answer) return;
            setCreated(answer);
            setOpen(false);
          }}
        >
          <h2 className="text-lg normal-case">{label}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
          {feedback && <div className="mt-4"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>{t("create-access")}</button>
            <button type="button" onClick={() => setOpen(false)} className={ghost}>{t("back")}</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={button}>{label}</button>
      )}
    </div>
  );
}

export function Field({ name, label, hint, wide, ...rest }: {
  name: string;
  label: string;
  hint?: string;
  wide?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className={fieldLabel}>{label}</span>
      <input name={name} {...rest} className={`${input} ${rest.type === "number" ? "tabular-nums" : ""}`} />
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

/** Bloquer, renvoyer un mot de passe, supprimer : toujours en deux temps pour le dernier. */
export function PersonActions({ path, active, leave }: { path: string; active: boolean; leave?: string }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [created, setCreated] = useState<Created | null>(null);
  const [asking, setAsking] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={ghost} onClick={() => void send(path, { method: "PATCH", body: { active: !active } })}>
          {t(active ? "block" : "unblock")}
        </button>
        <button
          type="button"
          disabled={busy}
          className={ghost}
          onClick={async () => {
            const answer = await send<Created>(`${path}/access`, { refresh: false });
            if (answer) setCreated(answer);
          }}
        >
          {t("new-password")}
        </button>
        {asking ? (
          <span role="group" aria-label={t("delete-sure")} className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{t("delete-sure")}</span>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={async () => {
                const answer = await send(path, { method: "DELETE", refresh: !leave });
                if (answer && leave) window.location.assign(leave);
                else setAsking(false);
              }}
              className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {t("delete")}
            </button>
            <button type="button" onClick={() => setAsking(false)} className={ghost}>{t("back")}</button>
          </span>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className={`${ghost} text-danger`}>{t("delete")}</button>
        )}
      </div>
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      {created && <Access created={created} onClose={() => setCreated(null)} />}
    </div>
  );
}

/** Virement libre : prime, avance ou correction. */
export function TransferForm({ kind, partyId, currency }: { kind: "RIDER" | "MERCHANT"; partyId: string; currency: string }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [round, setRound] = useState(0);
  return (
    <form
      key={round}
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const answer = await send("team/transfers", {
          body: { kind, partyId, currency: String(form.get("currency")).toUpperCase(), amount: Number(form.get("amount")), label: String(form.get("label")).trim() },
          done: t("transfer-done"),
        });
        if (answer) setRound(round + 1);
      }}
    >
      <Field name="amount" type="number" label={t("amount")} required min={1} step="any" inputMode="decimal" />
      <Field name="currency" label={t("currency")} required defaultValue={currency} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" />
      <Field name="label" label={t("transfer-label")} hint={t("transfer-hint")} required minLength={2} maxLength={160} wide />
      <div className="sm:col-span-2">
        <button type="submit" disabled={busy} className={button}>{t("transfer")}</button>
        {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      </div>
    </form>
  );
}
