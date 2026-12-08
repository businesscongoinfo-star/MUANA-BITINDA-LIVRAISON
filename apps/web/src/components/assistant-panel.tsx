"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  askPublicAssistant,
  createPublicTicket,
  SUPPORT_TOPIC_LABELS,
  type AssistantAnswer,
  type PublicTicketReceipt,
} from "@/lib/api";

/**
 * Discussion avec l'assistant du site — sans compte.
 *
 * Deux choses, dans cet ordre :
 *
 *  1. **l'assistant répond tout de suite** à partir du contenu publié
 *     (questions fréquentes, réglages, agences). Il ne lit aucun colis et ne
 *     donne aucun prix : c'est l'API qui le garantit, pas cet écran ;
 *  2. **s'il ne sait pas**, ou si la personne préfère un humain, elle ouvre un
 *     **ticket** : nom, e-mail, téléphone facultatif, sujet et message. Elle
 *     reçoit une référence `SUP-…` citable au téléphone, et l'équipe répond
 *     par e-mail.
 *
 * Le composant existe en deux formes : `inline` (dans une page) et en panneau
 * flottant (`AssistantDock`), pour que le même comportement soit disponible
 * partout sans dupliquer la logique.
 */

const STARTERS = [
  "Où est mon colis ?",
  "Combien coûte un envoi de 10 kg ?",
  "Comment créer mon compte client ?",
  "Mon carton est arrivé abîmé",
];

type Turn =
  | { role: "user"; text: string }
  | { role: "assistant"; answer: AssistantAnswer };

const TOPICS = ["COLIS", "RECLAMATION", "DEVIS", "PAIEMENT", "LIVRAISON", "AUTRE"];

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function AssistantPanel({
  variant = "inline",
  onClose,
}: {
  variant?: "inline" | "dock";
  onClose?: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"chat" | "ticket">("chat");
  const [ticket, setTicket] = useState<PublicTicketReceipt | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const ask = async (value: string) => {
    const text = value.trim();
    if (text.length < 2 || pending) return;
    setError(null);
    setQuestion("");
    setAsked(text);
    setTurns((current) => [...current, { role: "user", text }]);
    setPending(true);
    try {
      const answer = await askPublicAssistant(text);
      setTurns((current) => [...current, { role: "assistant", answer }]);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "L’assistant ne répond pas pour le moment. Vous pouvez ouvrir un ticket : l’équipe vous répondra.",
      );
    } finally {
      setPending(false);
    }
  };

  // `block: "nearest"` ne suffit pas : le panneau entier est défilé par la
  // page, ce qui fait sauter la fenêtre à chaque réponse. On garde le défilement
  // à l'intérieur de la zone des messages.
  useEffect(() => {
    const zone = list.current;
    if (zone) zone.scrollTop = zone.scrollHeight;
  }, [turns.length, mode]);

  const lastAnswer =
    [...turns].reverse().find((turn): turn is Extract<Turn, { role: "assistant" }> => turn.role === "assistant")
      ?.answer ?? null;

  if (ticket) {
    return (
      <div className={wrapperClass(variant)}>
        <Header onClose={onClose} subtitle="Ticket enregistré" />
        <div className="space-y-3 p-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-sm font-semibold text-emerald-900">
              Votre ticket est enregistré.
            </p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-900/80">
              Référence à citer au téléphone :{" "}
              <span className="font-mono font-semibold">{ticket.reference}</span>
              . L’équipe répond à l’adresse indiquée ; vous gardez cette
              référence pour tout échange.
            </p>
          </div>
          <p className="text-xs text-muted">
            Sujet : {ticket.subject}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setTicket(null);
                setMode("chat");
              }}
              className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-muted hover:border-brand hover:text-brand-dark"
            >
              Poser une autre question
            </button>
            <Link
              href="/compte"
              className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              Créer mon compte client
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (mode === "ticket") {
    return (
      <div className={wrapperClass(variant)}>
        <Header
          onClose={onClose}
          subtitle="Écrire à l’équipe"
          onBack={() => setMode("chat")}
        />
        <div className="max-h-[min(70vh,560px)] overflow-y-auto p-4">
          <TicketForm
            question={asked}
            onCreated={(receipt) => setTicket(receipt)}
            onCancel={() => setMode("chat")}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={wrapperClass(variant)}>
      <Header
        onClose={onClose}
        subtitle="Assistant automatique — pas un agent"
      />

      {/* La hauteur ne s'applique qu'au-delà de la première question : vide,
          le panneau gardait 180 px de blanc inutile au milieu de la page. */}
      <div
        ref={list}
        className={`space-y-3 overflow-y-auto p-4 ${
          turns.length === 0
            ? ""
            : "max-h-[min(56vh,460px)] min-h-[180px]"
        }`}
      >
        {turns.length === 0 && (
          <p className="text-xs leading-relaxed text-muted">
            Posez votre question : l’assistant répond à partir des
            informations publiées sur le site (services, bureaux, conditions,
            questions fréquentes). Il ne lit pas les colis d’un client — le
            suivi se fait sur la page « Suivre un colis », avec le numéro et
            les quatre derniers chiffres du téléphone.
          </p>
        )}

        {turns.map((turn, index) =>
          turn.role === "user" ? (
            <p
              key={index}
              className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand px-3 py-2 text-sm text-white"
            >
              {turn.text}
            </p>
          ) : (
            <div
              key={index}
              className="w-fit max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-background px-3 py-2"
            >
              <p className="whitespace-pre-line text-sm leading-relaxed">
                {turn.answer.answer}
              </p>
              {turn.answer.sources.length > 0 && (
                <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                  {turn.answer.sources.map((source) => (
                    <Link
                      key={source.href}
                      href={source.href}
                      className="font-medium text-brand hover:underline"
                    >
                      {source.label} →
                    </Link>
                  ))}
                </p>
              )}
            </div>
          ),
        )}

        {pending && (
          <p className="text-xs text-muted" role="status">
            L’assistant cherche…
          </p>
        )}

        {error && (
          <p className="rounded-lg bg-rose-50 p-2.5 text-xs leading-relaxed text-rose-800">
            {error}
          </p>
        )}

        {lastAnswer && !pending && (
          <div className="flex flex-wrap gap-1.5">
            {lastAnswer.suggestions.slice(0, 3).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() =>
                  suggestion.toLowerCase().includes("ticket")
                    ? setMode("ticket")
                    : ask(suggestion)
                }
                className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted transition hover:border-brand hover:text-brand-dark"
              >
                {suggestion}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMode("ticket")}
              className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-brand-dark"
            >
              Créer un ticket
            </button>
          </div>
        )}


      </div>

      <div className="border-t border-line p-3">
        {turns.length === 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() => ask(starter)}
                className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted transition hover:border-brand hover:text-brand-dark"
              >
                {starter}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void ask(question);
          }}
          className="flex gap-2"
        >
          <label className="sr-only" htmlFor="assistant-question">
            Votre question
          </label>
          <input
            id="assistant-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Écrivez votre question…"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          <button
            type="submit"
            disabled={pending || question.trim().length < 2}
            className="h-10 shrink-0 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            Envoyer
          </button>
        </form>
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] leading-relaxed text-muted">
          <span>Réponses automatiques sur la base du site.</span>
          {/* Sortie de secours toujours visible : sans elle, il fallait poser
              une question avant de voir le bouton « Créer un ticket ». */}
          <button
            type="button"
            onClick={() => setMode("ticket")}
            className="font-semibold text-brand hover:underline"
          >
            Ouvrir un ticket sans attendre →
          </button>
        </p>
      </div>
    </div>
  );
}

function wrapperClass(variant: "inline" | "dock") {
  return variant === "dock"
    ? "overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/20"
    : "overflow-hidden rounded-2xl border border-line bg-surface";
}

function Header({
  subtitle,
  onClose,
  onBack,
}: {
  subtitle: string;
  onClose?: () => void;
  onBack?: () => void;
}) {
  return (
    <header className="flex items-center gap-2 border-b border-line bg-brand-soft/60 px-3 py-2.5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Revenir à la discussion"
          className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/[0.05]"
        >
          ←
        </button>
      )}
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold text-white">
        NTP
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-tight">Aide NATAPHIL</p>
        <p className="truncate text-[11px] text-muted">{subtitle}</p>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer l’aide"
          className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-black/[0.05]"
        >
          ✕
        </button>
      )}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Ticket                                                                      */
/* -------------------------------------------------------------------------- */

function TicketForm({
  question,
  onCreated,
  onCancel,
}: {
  question: string | null;
  onCreated: (receipt: PublicTicketReceipt) => void;
  onCancel: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("COLIS");
  const [subject, setSubject] = useState(
    question ? question.slice(0, 130) : "",
  );
  const [message, setMessage] = useState(
    question
      ? `Question posée à l’assistant : « ${question} ».\n\n`
      : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    // Validation maison plutôt que celle du navigateur : les messages natifs
    // s'affichent dans la langue de l'appareil (« Please fill out this field »),
    // pas en français, et ne disent pas *quel* champ manque dans un formulaire
    // aussi long.
    if (fullName.trim().length < 2) {
      setError("Indiquez votre nom complet (2 caractères minimum).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Indiquez une adresse e-mail valide : c’est là que la réponse arrive.");
      return;
    }
    if (subject.trim().length < 3) {
      setError("Résumez votre demande en un sujet court (3 caractères minimum).");
      return;
    }
    if (message.trim().length < 10) {
      setError("Décrivez votre demande en quelques mots (10 caractères minimum).");
      return;
    }

    setBusy(true);
    try {
      const receipt = await createPublicTicket({
        fullName,
        email,
        phone: phone.trim() || undefined,
        subject,
        message,
        topic,
        question: question ?? undefined,
      });
      onCreated(receipt);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Le ticket n’a pas pu être enregistré. Réessayez ou appelez le bureau.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2.5">
      <p className="text-xs leading-relaxed text-muted">
        L’équipe répond par e-mail. Le téléphone est facultatif, mais c’est le
        moyen le plus rapide d’être rappelé.
      </p>

      <label className="block text-[11px] font-medium text-muted">
        Nom complet *
        <input
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
          minLength={2}
          autoComplete="name"
          className={inputClass}
        />
      </label>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block text-[11px] font-medium text-muted">
          E-mail *
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            placeholder="vous@exemple.com"
            className={inputClass}
          />
        </label>
        <label className="block text-[11px] font-medium text-muted">
          Téléphone
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            placeholder="+242 06 000 00 00"
            className={inputClass}
          />
        </label>
      </div>

      <label className="block text-[11px] font-medium text-muted">
        Sujet *
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          required
          minLength={3}
          maxLength={140}
          className={inputClass}
        />
      </label>

      <label className="block text-[11px] font-medium text-muted">
        Catégorie
        <select
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          className={inputClass}
        >
          {TOPICS.map((value) => (
            <option key={value} value={value}>
              {SUPPORT_TOPIC_LABELS[value] ?? value}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-[11px] font-medium text-muted">
        Votre message *
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          required
          minLength={10}
          maxLength={4000}
          rows={4}
          placeholder="Décrivez le colis, la date et le problème constaté…"
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 p-2.5 text-xs leading-relaxed text-rose-800"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Envoi…" : "Envoyer mon ticket"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-muted hover:border-brand"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Bouton flottant                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Bouton « Discuter » toujours accessible.
 *
 * Il ouvre le même panneau que la page d'aide. Sur téléphone, le panneau
 * occupe presque toute la largeur ; le bouton WhatsApp reste distinct pour ne
 * pas mélanger deux canaux.
 */
export function AssistantDock() {
  const [open, setOpen] = useState(false);

  return (
    <>
      {open && (
        <div
          className="fixed inset-x-3 bottom-20 z-50 sm:inset-x-auto sm:right-6 sm:w-[380px]"
          role="dialog"
          aria-label="Aide NATAPHIL"
        >
          <AssistantPanel variant="dock" onClose={() => setOpen(false)} />
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "Fermer l’aide" : "Discuter avec l’assistant"}
        className="fixed bottom-5 left-4 z-50 flex items-center gap-2 rounded-full bg-[#02578e] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-black/25 transition-transform hover:scale-[1.03] sm:left-6"
      >
        <span aria-hidden className="grid size-5 place-items-center">
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 9 9 0 0 1-3.9-.9L3 21l1.9-5.3A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z" />
          </svg>
        </span>
        <span className="hidden sm:inline">Discuter</span>
      </button>
    </>
  );
}
