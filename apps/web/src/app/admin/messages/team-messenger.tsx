"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Role } from "@mb/shared";
import { useDictionary } from "@/lib/i18n/client";
import {
  ApiError,
  listInternalThreads,
  markInternalThreadRead,
  openInternalThread,
  replyInternalThread,
  type Colleague,
  type InternalThread,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/**
 * Messagerie interne de l'équipe.
 *
 * Les agents se parlent **ici** plutôt que sur WhatsApp : la conversation
 * reste attachée au dossier, le collègue suivant la retrouve, et rien ne
 * disparaît avec le téléphone de quelqu'un.
 *
 * Le jeton de session est résolu dans le navigateur : l'écran ne reçoit jamais
 * une session en prop, et l'API revérifie la participation à chaque appel.
 */

const KIND_LABELS: Record<InternalThread["kind"], string> = {
  MESSAGE: "messages/kind-message",
  SHIPMENT: "messages/kind-shipment",
  URGENT: "messages/kind-urgent",
};

export function TeamMessenger({
  initialThreads,
  colleagues,
  selfId,
  initialRecipients = [],
}: {
  initialThreads: InternalThread[];
  colleagues: Colleague[];
  selfId: string;
  /** Collègue pré-sélectionné, quand on arrive depuis sa fiche. */
  initialRecipients?: string[];
}) {
  const text = useAdminText();
  const [threads, setThreads] = useState<InternalThread[]>(initialThreads);
  const [activeId, setActiveId] = useState<string | null>(
    initialThreads[0]?.id ?? null,
  );
  const [composing, setComposing] = useState(
    initialRecipients.length > 0 || initialThreads.length === 0,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const active = useMemo(
    () => threads.find((thread) => thread.id === activeId) ?? null,
    [threads, activeId],
  );

  /** Applique un fil renvoyé par l'API sans recharger la liste entière. */
  const upsert = useCallback((thread: InternalThread) => {
    setThreads((current) => {
      const next = current.some((row) => row.id === thread.id)
        ? current.map((row) => (row.id === thread.id ? thread : row))
        : [thread, ...current];
      return next.sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    });
    setActiveId(thread.id);
  }, []);

  const refresh = useCallback(async () => {
    const token = await currentIdToken();
    if (!token) return;
    try {
      const body = await listInternalThreads({ token });
      setThreads(body.data);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Messagerie indisponible pour le moment.",
      );
    }
  }, []);

  /** Marque le fil ouvert comme lu (sans bloquer l'affichage). */
  useEffect(() => {
    if (!active || active.unread === 0) return;
    void (async () => {
      const token = await currentIdToken();
      if (!token) return;
      await markInternalThreadRead(active.id, { token }).catch(() => undefined);
      setThreads((current) =>
        current.map((row) =>
          row.id === active.id ? { ...row, unread: 0 } : row,
        ),
      );
    })();
  }, [active]);

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-[300px_1fr]">
      <aside className="rounded-xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <h2 className="text-sm font-semibold">Conversations</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg px-2 py-1 text-[11px] text-muted hover:bg-black/[0.04]"
            >
              Actualiser
            </button>
            <button
              type="button"
              onClick={() => setComposing(true)}
              className="rounded-lg bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-dark"
            >
              {text("messages/ecrire")}
            </button>
          </div>
        </div>

        <ul className="max-h-[520px] divide-y divide-line overflow-y-auto">
          {threads.length === 0 && (
            <li className="px-3 py-6 text-center text-xs text-muted">
              {text("messages/aucune-conversation-ecrivez-a-un-collegue-pour")}
            </li>
          )}
          {threads.map((thread) => (
            <li key={thread.id}>
              <button
                type="button"
                onClick={() => {
                  setActiveId(thread.id);
                  setComposing(false);
                }}
                className={`block w-full px-3 py-2.5 text-left transition-colors ${
                  thread.id === activeId
                    ? "bg-brand/10"
                    : "hover:bg-black/[0.02]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-semibold">
                    {thread.subject}
                  </span>
                  {thread.unread > 0 && (
                    <span className="ml-auto rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {thread.unread}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted">
                  {thread.lastAuthorName ? `${thread.lastAuthorName} : ` : ""}
                  {thread.messages.at(-1)?.body ?? ""}
                </span>
                <span className="mt-1 flex items-center gap-1.5 text-[10px] text-muted">
                  {thread.direct
                    ? text("messages/direct")
                    : `${thread.participants.length} ${text(thread.participants.length > 1 ? "messages/membres" : "messages/membre")}`}
                  {thread.kind !== "MESSAGE" && ` · ${text(KIND_LABELS[thread.kind])}`}
                  {thread.trackingNumber && ` · ${thread.trackingNumber}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="rounded-xl border border-line bg-surface">
        {error && (
          <p className="m-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        {composing ? (
          <Composer
            colleagues={colleagues}
            initialRecipients={initialRecipients}
            pending={pending}
            setPending={setPending}
            onError={setError}
            onCreated={(thread) => {
              upsert(thread);
              setComposing(false);
            }}
            onCancel={() => setComposing(false)}
          />
        ) : active ? (
          <ThreadView
            key={active.id}
            thread={active}
            selfId={selfId}
            pending={pending}
            setPending={setPending}
            onError={setError}
            onUpdated={upsert}
          />
        ) : (
          <p className="p-8 text-center text-sm text-muted">
            {text("messages/choisissez-une-conversation-ou-ecrivez-a-un-co")}
          </p>
        )}
      </section>
    </div>
  );
}

function Composer({
  colleagues,
  initialRecipients,
  pending,
  setPending,
  onError,
  onCreated,
  onCancel,
}: {
  colleagues: Colleague[];
  initialRecipients: string[];
  pending: boolean;
  setPending: (value: boolean) => void;
  onError: (message: string | null) => void;
  onCreated: (thread: InternalThread) => void;
  onCancel: () => void;
}) {
  const text = useAdminText();
  const { t } = useDictionary();
  const [selected, setSelected] = useState<string[]>(initialRecipients);
  const [subject, setSubject] = useState("");
  const [kind, setKind] = useState<InternalThread["kind"]>("MESSAGE");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");

  const visible = colleagues.filter((colleague) =>
    `${colleague.fullName} ${colleague.agencyName ?? ""} ${colleague.role}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    onError(null);

    if (selected.length === 0) {
      onError(text("messages/choisissez-au-moins-un-collegue"));
      return;
    }
    if (message.trim().length === 0) {
      onError(text("messages/ecrivez-votre-message"));
      return;
    }

    setPending(true);
    try {
      const token = await currentIdToken();
      if (!token) {
        onError(text("messages/session-expiree-reconnectez-vous"));
        return;
      }
      const thread = await openInternalThread(
        {
          ...(selected.length === 1
            ? { recipientId: selected[0] }
            : { participantIds: selected }),
          subject: subject.trim() || undefined,
          kind,
          message: message.trim(),
        },
        { token },
      );
      setMessage("");
      setSelected([]);
      setSubject("");
      onCreated(thread);
    } catch (cause) {
      onError(
        cause instanceof ApiError
          ? cause.message
          : text("messages/message-non-envoye-pour-le-moment"),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Nouvelle conversation</h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-[11px] text-muted hover:text-foreground"
        >{text("messages/annuler")}</button>
      </div>

      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={text("messages/chercher-un-collegue-nom-agence")}
        className="mt-3 h-9 w-full rounded-lg border border-line px-2.5 text-sm outline-none focus:border-brand"
      />

      <ul className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-line">
        {visible.length === 0 && (
          <li className="px-2.5 py-3 text-xs text-muted">{text("messages/aucun-collegue-trouve")}</li>
        )}
        {visible.map((colleague) => {
          const checked = selected.includes(colleague.id);
          return (
            <li key={colleague.id} className="border-b border-line last:border-0">
              <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-black/[0.02]">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, colleague.id]
                        : current.filter((id) => id !== colleague.id),
                    )
                  }
                  className="size-3.5 accent-[var(--brand)]"
                />
                <span className="font-medium">{colleague.fullName}</span>
                <span className="text-muted">
                  {t.admin.roles[colleague.role as Role] ?? colleague.role}
                  {colleague.agencyName ? ` · ${colleague.agencyName}` : ""}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_150px]">
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="Objet (groupes uniquement)"
          maxLength={120}
          className="h-9 rounded-lg border border-line px-2.5 text-sm outline-none focus:border-brand"
        />
        <select
          value={kind}
          onChange={(event) =>
            setKind(event.target.value as InternalThread["kind"])
          }
          className="h-9 rounded-lg border border-line px-2 text-sm outline-none focus:border-brand"
        >
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <textarea
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        rows={4}
        maxLength={4000}
        placeholder={text("messages/votre-message-ph")}
        className="mt-2 w-full rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-brand"
      />

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Envoi…" : "Envoyer"}
      </button>
    </form>
  );
}

function ThreadView({
  thread,
  selfId,
  pending,
  setPending,
  onError,
  onUpdated,
}: {
  thread: InternalThread;
  selfId: string;
  pending: boolean;
  setPending: (value: boolean) => void;
  onError: (message: string | null) => void;
  onUpdated: (thread: InternalThread) => void;
}) {
  const text = useAdminText();
  const [draft, setDraft] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [thread.messages.length]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (draft.trim().length === 0) return;
    onError(null);
    setPending(true);
    try {
      const token = await currentIdToken();
      if (!token) {
        onError(text("messages/session-expiree-reconnectez-vous"));
        return;
      }
      const updated = await replyInternalThread(thread.id, draft.trim(), {
        token,
      });
      onUpdated(updated);
      setDraft("");
    } catch (cause) {
      onError(
        cause instanceof ApiError
          ? cause.message
          : text("messages/message-non-envoye-pour-le-moment"),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">{thread.subject}</h2>
          <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px]">
            {KIND_LABELS[thread.kind]}
          </span>
          {thread.trackingNumber && (
            <span className="font-mono text-[10px] text-muted">
              {thread.trackingNumber}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-muted">
          {thread.participants.map((person) => person.fullName).join(", ")}
        </p>
      </header>

      <ol className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4" style={{ maxHeight: 420 }}>
        {thread.messages.map((message) => {
          const mine = message.authorId === selfId;
          return (
            <li
              key={message.id}
              className={`max-w-[88%] rounded-xl px-3 py-2 text-sm ${
                mine ? "ml-auto bg-brand text-white" : "bg-black/[0.04]"
              }`}
            >
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                {mine ? "Vous" : message.authorName}
              </p>
              <p className="whitespace-pre-line leading-relaxed">{message.body}</p>
              <p className="mt-1 text-[10px] opacity-60">
                {new Date(message.createdAt).toLocaleString("fr-FR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </p>
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>

      <form onSubmit={send} className="border-t border-line p-3">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={2}
          maxLength={4000}
          placeholder={text("messages/repondre-a-l-equipe")}
          className="w-full rounded-lg border border-line px-2.5 py-2 text-sm outline-none focus:border-brand"
        />
        <div className="mt-1.5 flex items-center justify-between">
          <span className="text-[10px] text-muted">
            {text("messages/reste-dans-la-plateforme-le-dossier-et-la-repo")}
          </span>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {pending ? "Envoi…" : "Envoyer"}
          </button>
        </div>
      </form>
    </div>
  );
}
