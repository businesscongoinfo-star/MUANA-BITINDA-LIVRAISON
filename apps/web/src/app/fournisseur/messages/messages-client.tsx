"use client";

import { useState } from "react";
import {
  ApiError,
  markVendorConversationRead,
  replyVendorConversation,
  type VendorConversation,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { button, card } from "../styles";

/**
 * Messagerie de la boutique.
 *
 * Une colonne de conversations à gauche, le fil à droite ; sur téléphone, la
 * colonne devient un bandeau horizontal, puis le fil occupe l'écran. C'est la
 * même disposition que la messagerie du client, vue de l'autre côté.
 *
 * Les appels partent du navigateur avec le jeton courant : la réponse est
 * signée par le compte connecté, jamais par un champ du formulaire. Un fil
 * ouvert est marqué lu à la première réponse, et le compteur du menu tombe.
 */
export function VendorMessages({ conversations }: { conversations: VendorConversation[] }) {
  const text = useAdminText();
  const [rows, setRows] = useState(conversations);
  const [activeId, setActiveId] = useState(conversations[0]?.id ?? null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = rows.find((row) => row.id === activeId) ?? rows[0] ?? null;

  function open(row: VendorConversation) {
    setActiveId(row.id);
    setError(null);
    if (row.unread > 0) {
      void currentIdToken().then((token) => {
        if (!token) return;
        void markVendorConversationRead(row.id, { token });
      });
      setRows((current) =>
        current.map((item) => (item.id === row.id ? { ...item, unread: 0 } : item)),
      );
    }
  }

  async function send() {
    if (!active) return;
    const body = draft.trim();
    if (body.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const token = await currentIdToken();
      if (!token) throw new Error(text("vendeur/msg-session"));
      const next = await replyVendorConversation(active.id, body, { token });
      setRows((current) => current.map((row) => (row.id === next.id ? next : row)));
      setDraft("");
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : text("vendeur/msg-echec"),
      );
    } finally {
      setBusy(false);
    }
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center">
        <p className="text-[15px] font-medium">{text("vendeur/msg-vide")}</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">
          {text("vendeur/msg-vide-texte")}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {rows.map((row) => {
          const current = row.id === active?.id;
          return (
            <li key={row.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                onClick={() => open(row)}
                aria-current={current ? "true" : undefined}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  current
                    ? "border-brand/50 bg-brand/5"
                    : "border-line bg-surface hover:border-brand/30"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {row.clientName || text("vendeur/msg-client")}
                  </span>
                  {row.unread > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-semibold text-white">
                      {row.unread}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-muted">
                  {row.productName ?? row.subject}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {active && (
        <div className={card}>
          <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {active.clientName || text("vendeur/msg-client")}
              </p>
              <p className="truncate text-[13px] text-muted">
                {active.productName ? `${active.productName}, ` : ""}
                {active.subject}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[13px]">
              {active.clientEmail && (
                <a
                  href={`mailto:${active.clientEmail}`}
                  className="rounded-lg border border-line px-2 py-1 font-medium hover:border-brand/40"
                >
                  {active.clientEmail}
                </a>
              )}
              {active.productId && (
                <a
                  href={`/fournisseur/produits`}
                  className="rounded-lg border border-line px-2 py-1 font-medium hover:border-brand/40"
                >
                  {text("vendeur/msg-voir-article")}
                </a>
              )}
            </div>
          </header>

          <ul className="max-h-[26rem] space-y-2 overflow-y-auto px-4 py-3">
            {active.messages.map((message) => {
              const mine = message.author === "SHOP";
              return (
                <li key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-[15px] leading-relaxed ${
                      mine
                        ? "bg-brand"
                        : "border border-line bg-surface-2 text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-line break-words">{message.body}</p>
                    <p className={`mt-1 text-xs ${mine ? "text-black/55" : "text-muted"}`}>
                      {mine ? message.authorName : active.clientName || text("vendeur/msg-client")}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-line px-4 py-3">
            {error && (
              <p role="alert" className="mb-2 text-[13px] text-danger">
                {error}
              </p>
            )}
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">{text("vendeur/msg-reponse")}</span>
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={2}
                  placeholder={text("vendeur/msg-repondre")}
                  className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
                />
              </label>
              <button
                type="button"
                onClick={send}
                disabled={busy || draft.trim().length === 0}
                className={`${button} shrink-0`}
              >
                {busy ? text("vendeur/msg-envoi") : text("vendeur/msg-envoyer")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
