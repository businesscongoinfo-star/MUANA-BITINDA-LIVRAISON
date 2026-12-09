"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createQuote,
  ApiError,
  uploadQuoteAttachment,
  type QuoteInput,
  type QuoteMode,
  type QuoteResult,
} from "@/lib/api";
import { IconArrowRight, IconCheck } from "@/components/icons";
import { whatsappHref } from "@/lib/contact";
import type { Dictionary } from "@/lib/i18n";
import { QUOTE_PRESET_EVENT } from "@/components/service-quote-link";

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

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

/**
 * Modes de transport proposés.
 *
 * Les valeurs sont celles attendues par l'API (`QuoteMode`) : seuls les
 * libellés changent avec la langue, jamais le contrat d'envoi.
 */
const modesFor = (t: Dictionary["quote"]["form"]) => [
  { value: "AIR" as QuoteMode, label: t.modes.air },
  { value: "SEA" as QuoteMode, label: t.modes.sea },
  { value: "ROAD" as QuoteMode, label: t.modes.road },
  { value: "RAIL" as QuoteMode, label: t.modes.rail },
  { value: "GROUPAGE" as QuoteMode, label: t.modes.groupage },
  { value: "CONTAINER" as QuoteMode, label: t.modes.container },
  { value: "LOCAL" as QuoteMode, label: t.modes.local },
  { value: "A_CONFIRMER" as QuoteMode, label: t.modes.unknown },
];

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; result: QuoteResult };

const field =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15";
const label = "text-xs font-medium text-foreground";

export function QuoteForm({
  whatsapp,
  t,
  preset,
}: {
  whatsapp?: string;
  /** Textes du devis, dans la langue de la vitrine. */
  t: Dictionary["quote"];
  /**
   * Pré-remplissage depuis un service de la page d'accueil.
   *
   * Un visiteur qui clique « Demander un devis » sur la carte « Transport
   * maritime » ne doit pas re-saisir le mode : la demande part déjà qualifiée,
   * ce qui évite l'aller-retour « quel mode de transport ? ».
   */
  preset?: {
    mode?: QuoteMode;
    description?: string;
    originCountry?: string;
    destinationCountry?: string;
  };
}) {
  const f = t.form;
  const modes = modesFor(f);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    originCountry: preset?.originCountry ?? "",
    originCity: "",
    destinationCountry: preset?.destinationCountry ?? "",
    destinationCity: "",
    goodsType: "",
    packages: "",
    weightKg: "",
    volumeM3: "",
    mode: (preset?.mode ?? "AIR") as QuoteMode,
    desiredDate: "",
    description: preset?.description ?? "",
    company: "",
  });

  /**
   * Pièces jointes déjà téléversées (URLs renvoyées par l'API).
   *
   * Les fichiers sont envoyés **immédiatement** au choix de l'utilisateur :
   * une image de téléphone pèse plusieurs mégaoctets, l'inclure dans la
   * requête du devis la rendrait lente et la ferait perdre en cas de coupure.
   * Seules les URLs sont ensuite jointes au devis.
   */
  const [attachments, setAttachments] = useState<
    { url: string; name: string }[]
  >([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  /**
   * Qualification depuis une carte de service (« Démarrer »).
   *
   * Le formulaire écoute l'événement émis par la carte : le mode et l'objet de
   * la demande arrivent déjà remplis, et le champ concerné reçoit le focus.
   * `preset` reste un simple réglage initial, l'événement gère le clic.
   */
  useEffect(() => {
    const onPreset = (event: Event) => {
      const detail = (event as CustomEvent<{ mode?: QuoteMode; description?: string }>)
        .detail;
      if (!detail) return;
      setForm((current) => ({
        ...current,
        mode: detail.mode ?? current.mode,
        description: detail.description ?? current.description,
      }));
    };
    window.addEventListener(QUOTE_PRESET_EVENT, onPreset);
    return () => window.removeEventListener(QUOTE_PRESET_EVENT, onPreset);
  }, []);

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

  /**
   * Envoi d'une photo (liste de colisage, facture fournisseur…).
   *
   * Trois fichiers au maximum, 6 Mo chacun : le quota est aussi appliqué par
   * l'API, ce contrôle évite seulement d'attendre pour rien.
   */
  async function attach(files: FileList | null) {
    if (!files?.length) return;
    setUploadError(null);
    const room = 3 - attachments.length;
    if (room <= 0) {
      setUploadError(f.errors.tooMany);
      return;
    }
    const selected = Array.from(files).slice(0, room);
    setUploading(true);
    try {
      for (const file of selected) {
        if (file.size > 6 * 1024 * 1024) {
          setUploadError(fill(f.errors.tooBig, { name: file.name }));
          continue;
        }
        const stored = await uploadQuoteAttachment(file);
        setAttachments((current) => [...current, { url: stored.url, name: file.name }]);
      }
    } catch (error) {
      setUploadError(
        error instanceof ApiError
          ? error.message
          : f.errors.upload,
      );
    } finally {
      setUploading(false);
    }
  }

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
      attachments: attachments.length ? attachments.map((file) => file.url) : undefined,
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
            : f.errors.send,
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
          {result.accepted ? f.done.registered : f.done.received}
        </h3>
        {result.accepted && (
          <p className="mt-1 text-sm text-muted">
            {f.done.reference}{" "}
            <span className="font-mono text-base font-semibold text-brand-dark">
              {result.reference}
            </span>
            {` ${f.done.referenceHint}`}
          </p>
        )}

        <ul className="mt-4 space-y-2 text-sm text-muted">
          <li>
            {result.email === "sent"
              ? f.done.emailSent
              : result.email === "failed"
                ? f.done.emailFailed
                : f.done.emailOff}
          </li>
          <li>{f.done.teamReply}</li>
        </ul>

        {whatsapp && (
          <a
            href={whatsappHref(
              whatsapp,
              fill(f.done.whatsappMessage, { reference: result.reference }),
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#128c4b] px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110"
          >
            {f.done.whatsapp}
          </a>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/suivi"
            className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-brand"
          >
            {f.done.track}
          </Link>
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            className="text-sm font-medium text-muted underline-offset-4 hover:text-brand-dark hover:underline"
          >
            {f.done.again}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>{f.fields.fullName} *</span>
          <input
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={form.fullName}
            onChange={set("fullName")}
            className={field}
            placeholder={f.fields.fullNamePlaceholder}
          />
        </label>
        <label className="block">
          <span className={label}>{f.fields.phone} *</span>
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
          <span className={label}>{f.fields.email} *</span>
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
          <span className={label}>{f.fields.originCountry} *</span>
          <input
            required
            value={form.originCountry}
            onChange={set("originCountry")}
            className={field}
            placeholder="Chine"
          />
        </label>
        <label className="block">
          <span className={label}>{f.fields.originCity} *</span>
          <input
            required
            value={form.originCity}
            onChange={set("originCity")}
            className={field}
            placeholder="Guangzhou"
          />
        </label>
        <label className="block">
          <span className={label}>{f.fields.destinationCountry} *</span>
          <input
            required
            value={form.destinationCountry}
            onChange={set("destinationCountry")}
            className={field}
            placeholder="Congo"
          />
        </label>
        <label className="block">
          <span className={label}>{f.fields.destinationCity} *</span>
          <input
            required
            value={form.destinationCity}
            onChange={set("destinationCity")}
            className={field}
            placeholder="Brazzaville"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>{f.fields.goodsType} *</span>
          <input
            required
            value={form.goodsType}
            onChange={set("goodsType")}
            className={field}
            placeholder={f.fields.goodsTypePlaceholder}
          />
        </label>

        <label className="block">
          <span className={label}>{f.fields.packages}</span>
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
          <span className={label}>{f.fields.weight}</span>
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
          <span className={label}>{f.fields.volume}</span>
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
          <span className={label}>{f.fields.mode} *</span>
          <select value={form.mode} onChange={set("mode")} className={field}>
            {modes.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>{f.fields.date}</span>
          <input
            type="date"
            value={form.desiredDate}
            onChange={set("desiredDate")}
            className={field}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={label}>{f.fields.description}</span>
          <textarea
            rows={4}
            maxLength={2000}
            value={form.description}
            onChange={set("description")}
            className={field}
            placeholder={f.fields.descriptionPlaceholder}
          />
        </label>

        <div className="sm:col-span-2">
          <span className={label}>{f.fields.attachments}</span>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            {f.fields.attachmentsHint}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-medium transition hover:border-brand ${
                uploading || attachments.length >= 3
                  ? "cursor-not-allowed opacity-50"
                  : ""
              }`}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                multiple
                disabled={uploading || attachments.length >= 3}
                onChange={(event) => {
                  void attach(event.target.files);
                  event.target.value = "";
                }}
                className="sr-only"
              />
              {uploading ? f.fields.uploading : f.fields.chooseFiles}
            </label>
            {attachments.map((file) => (
              <span
                key={file.url}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1.5 text-[11px] text-brand-dark"
              >
                <IconCheck className="size-3.5" />
                {file.name}
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((current) =>
                      current.filter((item) => item.url !== file.url),
                    )
                  }
                  className="ml-0.5 text-brand-dark/60 hover:text-accent-red"
                  aria-label={fill(f.fields.remove, { name: file.name })}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          {uploadError && (
            <p role="status" className="mt-2 text-[11px] text-accent-red">
              {uploadError}
            </p>
          )}
        </div>
      </div>

      {/* Champ piège : invisible pour un humain, rempli par les robots. */}
      <div aria-hidden="true" className="absolute h-0 w-0 overflow-hidden">
        <label>
          {f.fields.company}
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
        {f.required} {f.privacyBefore}{" "}
        <Link href="/confidentialite" className="underline underline-offset-2">
          {f.privacyLink}
        </Link>
        {f.privacyAfter}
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
        {state.kind === "sending" ? f.sending : f.submit}
        <IconArrowRight className="size-4" />
      </button>

      {summary && (
        <p className="mt-2 text-[11px] text-muted">
          {fill(f.route, { route: summary })}
        </p>
      )}
    </form>
  );
}
