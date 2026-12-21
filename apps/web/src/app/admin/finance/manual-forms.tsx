"use client";

import { useActionState } from "react";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { formatMoney, type Currency, type FinanceEntry } from "@/lib/api";
import { createEntry, deleteEntry, recordPayment } from "./actions";

const CURRENCIES = ["USD", "CNY", "AED", "EUR", "XAF"];

/* ————————————————— Écriture de caisse manuelle ————————————————— */

export function EntryForm({
  agencies,
  currency,
}: {
  agencies: { id: string; name: string; city?: string | null }[];
  currency: string;
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState<ActionState, FormData>(
    createEntry,
    EMPTY_ACTION_STATE,
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] font-medium">
          {text("finance/type")}
          <select
            name="type"
            defaultValue="RECETTE"
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          >
            <option value="RECETTE">{text("finance/type-recette")}</option>
            <option value="DEPENSE">{text("finance/type-depense")}</option>
          </select>
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/montant")}
          <input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            placeholder="0"
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          />
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/devise")}
          <select
            name="currency"
            defaultValue={currency}
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/th-date")}
          <input
            name="date"
            type="date"
            defaultValue={today}
            required
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          />
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/agence")}
          <select
            name="agencyId"
            defaultValue=""
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          >
            <option value="">{text("finance/toutes-agences")}</option>
            {agencies.map((agency) => (
              <option key={agency.id} value={agency.id}>
                {agency.name}
                {agency.city ? ` — ${agency.city}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/note")}
          <input
            name="note"
            maxLength={300}
            placeholder={text("finance/note-ph")}
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          />
        </label>
      </div>
      <StateMessage state={state} />
      <button
        type="submit"
        disabled={pending}
        className="h-10 w-full rounded-md bg-brand text-[11px] font-bold uppercase tracking-wide text-brand-fg shadow-brand transition hover:bg-brand-hover disabled:opacity-60 sm:w-auto sm:px-6"
      >
        {text("finance/enregistrer")}
      </button>
    </form>
  );
}

/* ————————————————— Encaissement d'un colis ————————————————— */

export function PaymentForm() {
  const text = useAdminText();
  const [state, action, pending] = useActionState<ActionState, FormData>(
    recordPayment,
    EMPTY_ACTION_STATE,
  );

  return (
    <form action={action} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] font-medium">
          {text("finance/suivi-numero")}
          <input
            name="trackingNumber"
            required
            maxLength={64}
            placeholder="MB-0000"
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          />
        </label>
        <label className="block text-[11px] font-medium">
          {text("finance/montant-recu")}
          <input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            placeholder={text("finance/montant-recu-ph")}
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface-2 px-3 text-sm focus:border-brand"
          />
        </label>
      </div>
      <StateMessage state={state} />
      <button
        type="submit"
        disabled={pending}
        className="h-10 w-full rounded-md bg-success-soft px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-success-text shadow-soft transition hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {text("finance/encaisser-btn")}
      </button>
    </form>
  );
}

/* ————————————————— Liste des écritures ————————————————— */

export function EntriesList({ entries }: { entries: FinanceEntry[] }) {
  const text = useAdminText();
  if (entries.length === 0) return null;

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("finance/ecritures-titre")}</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead>
            <tr className="border-b border-line text-muted">
              <th className="py-2 pr-3 font-medium">{text("finance/th-date")}</th>
              <th className="py-2 pr-3 font-medium">{text("finance/th-type")}</th>
              <th className="py-2 pr-3 font-medium">{text("finance/note")}</th>
              <th className="py-2 pr-3 font-medium">{text("finance/agence")}</th>
              <th className="py-2 pr-3 text-right font-medium">
                {text("finance/th-montant")}
              </th>
              <th className="py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EntryRow({ entry }: { entry: FinanceEntry }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState<ActionState, FormData>(
    deleteEntry,
    EMPTY_ACTION_STATE,
  );
  const income = entry.type === "RECETTE";

  return (
    <tr className="border-b border-line last:border-0">
      <td className="py-2 pr-3 tabular-nums">{entry.date}</td>
      <td className="py-2 pr-3">
        <span
          className={
            income
              ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300"
              : "rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700"
          }
        >
          {income ? text("finance/recette") : text("finance/depense")}
        </span>
      </td>
      <td className="max-w-48 truncate py-2 pr-3 text-muted">
        {entry.note ?? "—"}
      </td>
      <td className="py-2 pr-3 text-muted">{entry.agency ?? "—"}</td>
      <td className="py-2 pr-3 text-right font-semibold tabular-nums">
        {formatMoney(entry.amount, entry.currency as Currency)}
      </td>
      <td className="py-2 text-right">
        <form action={action} className="inline">
          <input type="hidden" name="id" value={entry.id} />
          <button
            type="submit"
            disabled={pending}
            className="text-[11px] text-red-600 hover:underline disabled:opacity-50"
          >
            {text("finance/supprimer")}
          </button>
        </form>
        {state.error ? (
          <span className="ml-2 text-[10px] text-red-600">{state.error}</span>
        ) : null}
      </td>
    </tr>
  );
}

/* ————————————————— Messages d'état ————————————————— */

function StateMessage({ state }: { state: ActionState }) {
  if (state.error) {
    return <p className="text-[11px] text-red-600">{state.error}</p>;
  }
  if (state.ok) {
    return <p className="text-[11px] font-medium text-brand-dark">{state.ok}</p>;
  }
  return null;
}
