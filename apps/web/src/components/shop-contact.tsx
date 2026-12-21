"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ApiError,
  markShopConversationRead,
  replyShopConversation,
  startShopConversation,
  type ClientConversation,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/**
 * Messagerie avec une boutique, côté client.
 *
 * Un seul composant sert trois usages, parce que c'est le même geste :
 *  - **poser une question** depuis la page d'un article (« vous l'avez en
 *    bleu ? ») — l'article est alors rattaché au fil ;
 *  - **écrire à la boutique** depuis son en-tête, sans article ;
 *  - **répondre** dans un fil déjà ouvert, depuis l'espace client.
 *
 * Les appels partent du navigateur avec le jeton Firebase courant : sans
 * session, l'API répond 401 et l'écran propose la connexion — qui ramène
 * ensuite sur la page d'origine (`next`).
 */

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const timeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function when(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? "" : timeFormat.format(date);
}

/** Fil de discussion : messages, puis zone d'écriture. */
export function ConversationThread({
  conversation,
  onSent,
  compact,
}: {
  conversation: ClientConversation;
  onSent?: (next: ClientConversation) => void;
  /** Version encadrée pour un panneau, sans titre de page. */
  compact?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thread, setThread] = useState(conversation);

  async function send() {
    const body = draft.trim();
    if (body.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const token = await currentIdToken();
      if (!token) throw new Error("Session expirée : reconnectez-vous.");
      const next = await replyShopConversation(thread.id, body, { token });
      setThread(next);
      setDraft("");
      onSent?.(next);
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : "Message non envoyé pour le moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`flex flex-col ${compact ? "" : "rounded-2xl border border-line bg-surface"}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{thread.vendorName}</p>
          <p className="truncate text-[11px] text-muted">
            {thread.productName ? `${thread.productName} · ` : ""}
            {thread.subject}
          </p>
        </div>
        <Link
          href={`/boutique/b/${thread.vendorSlug}`}
          className="shrink-0 text-[11px] font-medium text-brand hover:underline"
        >
          Voir la boutique →
        </Link>
      </header>

      <ul className="max-h-[22rem] space-y-2 overflow-y-auto px-4 py-3">
        {thread.messages.map((message) => {
          const mine = message.author === "CLIENT";
          return (
            <li
              key={message.id}
              className={`flex ${mine ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                  mine
                    ? "bg-brand text-white"
                    : "border border-line bg-background text-foreground"
                }`}
              >
                <p className="whitespace-pre-line break-words">{message.body}</p>
                <p
                  className={`mt-1 text-[10px] ${mine ? "text-white/70" : "text-muted"}`}
                >
                  {mine ? "Vous" : message.authorName} · {when(message.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-line px-4 py-3">
        {error && (
          <p role="alert" className="mb-2 text-[11px] text-rose-300">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Votre message</span>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={2}
              placeholder="Écrivez votre message…"
              className={inputClass}
            />
          </label>
          <button
            type="button"
            onClick={send}
            disabled={busy || draft.trim().length === 0}
            className="h-10 shrink-0 rounded-xl bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-surface-2"
          >
            {busy ? "…" : "Envoyer"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Bouton « Écrire à la boutique ».
 *
 * Sur la page d'un article, `productId`/`productName` sont fournis : la
 * question arrive chez le vendeur avec la fiche sous les yeux, et un même
 * article garde un seul fil. Sans session, le bouton renvoie vers la
 * connexion en conservant la page d'origine.
 */
export function ContactShopButton({
  vendorSlug,
  vendorName,
  productId,
  productName,
  label,
  next,
  variant = "solid",
}: {
  vendorSlug: string;
  vendorName: string;
  productId?: string;
  productName?: string;
  label?: string;
  /** Page de retour après connexion. */
  next: string;
  variant?: "solid" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState<ClientConversation | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const className =
    variant === "solid"
      ? "rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
      : "rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold hover:border-brand/50";

  if (conversation) {
    return (
      <div className="mt-3">
        <ConversationThread
          conversation={conversation}
          compact
          onSent={(next) => {
            setConversation(next);
            void currentIdToken().then((token) => {
              if (token) void markShopConversationRead(next.id, { token });
            });
          }}
        />
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label ?? "Écrire à la boutique"}
      </button>
    );
  }

  async function send() {
    const body = draft.trim();
    if (body.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const token = await currentIdToken();
      if (!token) {
        setNeedsLogin(true);
        return;
      }
      const created = await startShopConversation(
        {
          vendorSlug,
          productId,
          productName,
          subject: productName ? `Question sur « ${productName} »` : undefined,
          message: body,
        },
        { token },
      );
      setConversation(created);
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : "Message non envoyé pour le moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold">Écrire à {vendorName}</p>
      <p className="mt-0.5 text-[11px] text-muted">
        {productName
          ? `Votre question part avec l’article « ${productName} ».`
          : "La boutique reçoit votre message et vous répond ici."}
      </p>

      {needsLogin ? (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/15 p-3 text-[12px] text-amber-200">
          <p>
            Connectez-vous pour écrire à la boutique : votre conversation et les
            réponses restent dans votre espace client.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={`/compte?next=${encodeURIComponent(next)}`}
              className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-white"
            >
              Se connecter
            </Link>
            <Link
              href={`/compte?inscription=1&next=${encodeURIComponent(next)}`}
              className="rounded-lg border border-amber-300 px-3 py-1.5 text-[11px] font-semibold"
            >
              Créer mon compte
            </Link>
          </div>
        </div>
      ) : (
        <>
          <label className="mt-2 block">
            <span className="sr-only">Votre message</span>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={3}
              placeholder={
                productName
                  ? "Est-ce disponible en une autre taille, couleur… ?"
                  : "Bonjour, j’aimerais un renseignement…"
              }
              className={inputClass}
            />
          </label>
          {error && (
            <p role="alert" className="mt-2 text-[11px] text-rose-300">
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={send}
              disabled={busy || draft.trim().length === 0}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-surface-2"
            >
              {busy ? "Envoi…" : "Envoyer"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-muted hover:border-brand/40"
            >
              Annuler
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Liste + fil, pour l'espace client.
 *
 * Le client a plusieurs conversations (une par boutique, une par article) :
 * une colonne de choix à gauche, le fil à droite. Sur téléphone, le choix
 * passe en bandeau horizontal — on garde un seul écran, pas deux pages.
 */
export function ClientShopConversations({
  conversations,
}: {
  conversations: ClientConversation[];
}) {
  const [activeId, setActiveId] = useState(conversations[0]?.id ?? null);
  const [rows, setRows] = useState(conversations);
  const active = rows.find((row) => row.id === activeId) ?? rows[0] ?? null;

  if (!active) return null;

  return (
    <div className="grid gap-3 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {rows.map((row) => {
          const current = row.id === active.id;
          return (
            <li key={row.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                onClick={() => setActiveId(row.id)}
                aria-current={current ? "true" : undefined}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  current
                    ? "border-brand/50 bg-brand/5"
                    : "border-line bg-surface hover:border-brand/30"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
                    {row.vendorName}
                  </span>
                  {row.unread > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {row.unread}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted">
                  {row.productName ?? row.subject}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <ConversationThread
        key={active.id}
        conversation={active}
        onSent={(next) =>
          setRows((current) => current.map((row) => (row.id === next.id ? next : row)))
        }
      />
    </div>
  );
}
