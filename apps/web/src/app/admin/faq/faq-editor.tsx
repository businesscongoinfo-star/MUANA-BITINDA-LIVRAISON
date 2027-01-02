"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { PublicFaqEntry } from "@/lib/api";
import { saveFaq, toggleFaq } from "./actions";

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Édition d'une question fréquente.
 *
 * Les questions servies par défaut (`default-…`) ne sont pas encore en base :
 * les modifier crée une version enregistrée, ce qui est le comportement
 * attendu — l'administrateur reprend la main sur le contenu publié.
 */
export function FaqEditor({ entry }: { entry: PublicFaqEntry }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveFaq, EMPTY_ACTION_STATE);
  const [toggleState, toggle, toggling] = useActionState(
    toggleFaq,
    EMPTY_ACTION_STATE,
  );
  const [open, setOpen] = useState(false);

  const stored = !entry.id.startsWith("default-");

  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{entry.question}</p>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">
            {entry.answer}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs">
          <span className="rounded-full bg-background px-2 py-0.5 font-medium text-muted ring-1 ring-line">
            #{entry.order} · {entry.category}
          </span>
          {entry.isActive ? (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-200">
              {text("faq/publiee")}
            </span>
          ) : (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold text-muted ring-1 ring-slate-200">
              {text("faq/retiree")}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="rounded-lg border border-line px-2.5 py-1 text-[13px] font-medium hover:border-brand"
        >
          {open ? text("faq/fermer") : text("faq/modifier")}
        </button>

        <form action={toggle}>
          <input type="hidden" name="id" value={stored ? entry.id : ""} />
          <input type="hidden" name="active" value={entry.isActive ? "false" : "true"} />
          <button
            type="submit"
            disabled={toggling || !stored}
            title={
              stored
                ? undefined
                : text("faq/enregistrez-dabord")
            }
            className="rounded-lg border border-line px-2.5 py-1 text-[13px] font-medium hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            {entry.isActive ? text("faq/retirer-du-site") : text("faq/republier")}
          </button>
        </form>

        {toggleState.error && (
          <span className="text-[13px] text-rose-300">{toggleState.error}</span>
        )}
        {toggleState.ok && (
          <span className="text-[13px] text-emerald-300">{toggleState.ok}</span>
        )}
      </div>

      {open && (
        <form action={save} className="mt-3 border-t border-line pt-3">
          <input type="hidden" name="id" value={stored ? entry.id : ""} />
          {state.error && (
            <p role="alert" className="mb-2 rounded-lg bg-rose-500/15 p-2 text-[13px] text-rose-300">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p role="status" className="mb-2 rounded-lg bg-emerald-500/15 p-2 text-[13px] text-emerald-300">
              {state.ok}
            </p>
          )}

          <label className="text-[13px] font-medium text-muted">
            Question
            <input
              name="question"
              defaultValue={entry.question}
              required
              minLength={3}
              className={inputClass}
            />
          </label>
          <label className="mt-2 block text-[13px] font-medium text-muted">
            {text("faq/reponse")}
            <textarea
              name="answer"
              defaultValue={entry.answer}
              required
              minLength={3}
              rows={4}
              className={inputClass}
            />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-[13px] font-medium text-muted">
              {text("faq/categorie")}
              <input
                name="category"
                defaultValue={entry.category}
                className={inputClass}
              />
            </label>
            <label className="text-[13px] font-medium text-muted">
              Ordre d&apos;affichage
              <input
                name="order"
                type="number"
                min={0}
                defaultValue={entry.order}
                className={inputClass}
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
          >
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      )}
    </article>
  );
}

/** Ajout d'une nouvelle question. */
export function FaqCreate() {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveFaq, EMPTY_ACTION_STATE);

  return (
    <form action={action} className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold">{text("faq/ajouter-une-question")}</p>
      <p className="mt-0.5 text-[13px] text-muted">
        {text("faq/elle-apparaitra")}
      </p>

      {state.error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-500/15 p-2 text-[13px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-2 rounded-lg bg-emerald-500/15 p-2 text-[13px] text-emerald-300">
          {state.ok}
        </p>
      )}

      <label className="mt-2 block text-[13px] font-medium text-muted">
        Question
        <input name="question" required minLength={3} className={inputClass} />
      </label>
      <label className="mt-2 block text-[13px] font-medium text-muted">
        {text("faq/reponse")}
        <textarea name="answer" required minLength={3} rows={3} className={inputClass} />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[13px] font-medium text-muted">
          {text("faq/categorie")}
          <input name="category" defaultValue="general" className={inputClass} />
        </label>
        <label className="text-[13px] font-medium text-muted">
          Ordre
          <input name="order" type="number" min={0} className={inputClass} />
        </label>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? text("faq/ajout-encours") : text("faq/ajouter-la-question")}
      </button>
    </form>
  );
}
