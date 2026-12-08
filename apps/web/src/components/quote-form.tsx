"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  createQuote,
  ApiError,
  type QuoteInput,
  type QuoteMode,
  type QuoteResult,
} from "@/lib/api";
import { IconArrowRight, IconCheck } from "@/components/icons";
import { whatsappHref } from "@/lib/contact";

/**
 * Formulaire de demande de devis.
 *
 * Il parle au **vrai** backend (`POST /api/quotes`) : aucune confirmation n'est
 * affichée sans la référence renvoyée par le serveur. Si l'enregistrement
 * échoue, l'erreur est montrée telle quelle et le contenu de la saisie est
 * conservé, pour que le visiteur ne recommence pas de zéro.
 *
 * Trois points d'attention :
 *  - `company` est un champ piège, masqué aux humains : s'il est rempli, le
 *    serveur n'enregistre rien ;
 *  - les valeurs numériques vides ne partent pas (`undefined`) plutôt que `0`,
 *    qui serait un poids faux ;
 *  - après succès, proposer WhatsApp n'est qu'une **proposition** : on
 *    n'envoie jamais de message au nom du client.
 */

const MODES: { value: QuoteMode; label: string }[] = [
  { value: "AIR", label: "Transport aérien" },
  { value: "SEA", label: "Transport maritime" },
  { value: "ROAD", label: "Transport routier" },
  { value: "RAIL", label: "Transport ferroviaire" },
  { value: "GROUPAGE", label: "Groupage" },
  { value: "CONTAINER", label: "Conteneur complet (20' / 40')" },
  { value: "LOCAL", label: "Livraison locale" },
  { value: "A_CONFIRMER", label: "Je ne sais pas encore" },
];

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; result: QuoteResult };

const field =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15";
const label = "text-xs font-medium text-foreground";

export function QuoteForm({ whatsapp }: { whatsapp?: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    originCountry: "",
    originCity: "",
    destinationCountry: "",
    destinationCity: "",
    goodsType: "",
    packages: "",
    weightKg: "",
    volumeM3: "",
    mode: "AIR" as QuoteMode,
    desiredDate: "",
    description: "",
    company: "",
  });

  const set = (key: keyof typeof form) => (
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const numberOrUndefined = (value: string) => {
    const parsed = Number(value.replace(",", "."));
    return value.trim() && Number.isFinite(parsed) ? parsed : undefined;
  };

  const summary = useMemo(() => {
    if (!form.originCity || !form.destinationCity) return null;
    return `${form.originCity} → ${form.destinationCity}`;
  }, [form.originCity, form.destinationCity]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind === "sending") return;
    setState({ kind: "sending" });

    const payload: QuoteInput = {
      fullName: form.fullName,
      phone: form.phone,
      email: form.email,
      originCountry: form.originCountry,
      originCity: form.originCity,
      destinationCountry: form.destinationCountry,
      destinationCity: form.destinationCity,
      goodsType: form.goodsType,
      packages: numberOrUndefined(form.packages),
      weightKg: numberOrUndefined(form.weightKg),
      volumeM3: numberOrUndefined(form.volumeM3),
      mode: form.mode,
      desiredDate: form.desiredDate || undefined,
      description: form.description || undefined,
      company: form.company,
    };

    try {
      const result = await createQuote(payload);
      setState({ kind: "done", result });
    } catch (error) {
      setState({
        kind: "error",
        message:
          error instanceof ApiError
            ? error.message
            : "La demande n'a pas pu être envoyée. Vérifiez votre connexion puis réessayez.",
      });
    }
  }

  if (state.kind === "done") {
    const { result } = state;
    return (
      <div className="rounded-2xl border border-brand/20 bg-surface p-6 sm:p-8">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
          <IconCheck className="size-6" />
        </span>
        <h3 className="mt-4 text-xl font-semibold text-foreground">
          {result.accepted ? "Votre demande est enregistrée." : "Demande reçue."}
        </h3>
        {result.accepted && (
          <p className="mt-1 text-sm text-muted">
            Votre référence :{" "}
            <span className="font-mono text-base font-semibold text-brand-dark">
              {result.reference}
            </span>
            . Conservez-la : elle identifie votre demande dans tous nos échanges.
          </p>
        )}

        <ul className="mt-4 space-y-2 text-sm text-muted">
          <li>
            {result.email === "sent"
              ? "Un e-mail de confirmation vient de vous être envoyé."
              : result.email === "failed"
                ? "Votre demande est bien enregistrée, mais l'e-mail de confirmation n'a pas pu partir. Notre équipe la voit dans son tableau de bord."
                : "Votre demande est enregistrée ; l'envoi d'e-mail n'est pas activé sur cet environnement."}
          </li>
          <li>Notre équipe commerciale revient vers vous avec une proposition.</li>
        </ul>

        {whatsapp && (
          <a
            href={whatsappHref(
              whatsapp,
              `Bonjour, je viens d'envoyer une demande de devis ${result.reference} depuis votre site.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#128c4b] px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110"
          >
            Envoyer ma référence sur WhatsApp
          </a>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/suivi"
            className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-brand"
          >
            Suivre un colis
          </Link>
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            className="text-sm font-medium text-muted underline-offset-4 hover:text-brand-dark hover:underline"
          >
            Faire une autre demande
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Nom complet *</span>
          <input
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={form.fullName}
            onChange={set("fullName")}
            className={field}
            placeholder="Prénom et nom"
          />
        </label>
        <label className="block">
          <span className={label}>Téléphone *</span>
          <input
            required
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={set("phone")}
            className={field}
            placeholder="+242 06 000 00 00"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>E-mail *</span>
          <input
            required
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set("email")}
            className={field}
            placeholder="vous@exemple.com"
          />
        </label>

        <label className="block">
          <span className={label}>Pays de départ *</span>
          <input
            required
            value={form.originCountry}
            onChange={set("originCountry")}
            className={field}
            placeholder="Chine"
          />
        </label>
        <label className="block">
          <span className={label}>Ville de départ *</span>
          <input
            required
            value={form.originCity}
            onChange={set("originCity")}
            className={field}
            placeholder="Guangzhou"
          />
        </label>
        <label className="block">
          <span className={label}>Pays de destination *</span>
          <input
            required
            value={form.destinationCountry}
            onChange={set("destinationCountry")}
            className={field}
            placeholder="Congo"
          />
        </label>
        <label className="block">
          <span className={label}>Ville de destination *</span>
          <input
            required
            value={form.destinationCity}
            onChange={set("destinationCity")}
            className={field}
            placeholder="Brazzaville"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>Type de marchandise *</span>
          <input
            required
            value={form.goodsType}
            onChange={set("goodsType")}
            className={field}
            placeholder="Textile, électroménager, cosmétiques…"
          />
        </label>

        <label className="block">
          <span className={label}>Nombre de colis</span>
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={form.packages}
            onChange={set("packages")}
            className={field}
            placeholder="12"
          />
        </label>
        <label className="block">
          <span className={label}>Poids estimé (kg)</span>
          <input
            type="number"
            min={0}
            step="0.1"
            inputMode="decimal"
            value={form.weightKg}
            onChange={set("weightKg")}
            className={field}
            placeholder="340"
          />
        </label>
        <label className="block">
          <span className={label}>Volume estimé (m³)</span>
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={form.volumeM3}
            onChange={set("volumeM3")}
            className={field}
            placeholder="2,5"
          />
        </label>
        <label className="block">
          <span className={label}>Mode de transport *</span>
          <select value={form.mode} onChange={set("mode")} className={field}>
            {MODES.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>Date souhaitée d&apos;expédition</span>
          <input
            type="date"
            value={form.desiredDate}
            onChange={set("desiredDate")}
            className={field}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>Description de la marchandise</span>
          <textarea
            rows={4}
            maxLength={2000}
            value={form.description}
            onChange={set("description")}
            className={field}
            placeholder="Nature, emballage, contraintes particulières, adresse de livraison…"
          />
        </label>
      </div>

      {/* Champ piège : invisible pour un humain, rempli par les robots. */}
      <div aria-hidden="true" className="absolute h-0 w-0 overflow-hidden">
        <label>
          Société
          <input
            tabIndex={-1}
            autoComplete="off"
            value={form.company}
            onChange={(event) =>
              setForm((current) => ({ ...current, company: event.target.value }))
            }
          />
        </label>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Les champs marqués * sont obligatoires. Vos coordonnées servent
        uniquement à traiter cette demande — voir notre{" "}
        <Link href="/confidentialite" className="underline underline-offset-2">
          politique de confidentialité
        </Link>
        . Le formulaire n&apos;envoie aucune donnée à un tiers.
      </p>

      {state.kind === "error" && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-accent-red/30 bg-accent-red/5 px-3 py-2 text-sm text-accent-red"
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={state.kind === "sending"}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        {state.kind === "sending" ? "Envoi en cours…" : "Envoyer ma demande de devis"}
        <IconArrowRight className="size-4" />
      </button>

      {summary && (
        <p className="mt-2 text-[11px] text-muted">Trajet : {summary}</p>
      )}
    </form>
  );
}
