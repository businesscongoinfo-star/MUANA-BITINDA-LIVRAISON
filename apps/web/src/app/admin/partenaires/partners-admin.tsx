"use client";

import { useRef, useState, useTransition } from "react";
import { AFRICAN_COUNTRY_CODES, COUNTRIES } from "@mb/shared";
import type { Partner } from "@/lib/api";
import { compressImage } from "@/lib/image-compress";
import { flag } from "@/lib/flag";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { savePartnersAction, uploadPartnerLogoAction } from "./actions";

const AFRICAN = new Set<string>(AFRICAN_COUNTRY_CODES);

/** Deux groupes dans chaque select : d'abord l'Afrique, puis le reste. */
function countryOptions() {
  const sortByName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, "fr");
  const african = COUNTRIES.filter((c) => AFRICAN.has(c.code)).sort(sortByName);
  const others = COUNTRIES.filter((c) => !AFRICAN.has(c.code)).sort(sortByName);
  return { african, others };
}

function blankPartner(): Partner {
  return {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    country: "CG",
    logoUrl: "",
    active: true,
  };
}

/**
 * Écran d'édition de la liste des partenaires.
 *
 * Une seule écriture pour tout l'écran (« Enregistrer la liste ») : les
 * ajouts, le réordonnancement et les masquages se font en local, la
 * sauvegarde remplace le document d'un bloc et revalide le bandeau public.
 */
export function PartnersAdmin({ initial }: { initial: Partner[] }) {
  const text = useAdminText();
  const [rows, setRows] = useState<Partner[]>(initial);
  const [message, setMessage] = useState<{ ok: boolean; body: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const targetId = useRef<string>("");

  const { african, others } = countryOptions();

  function update(id: string, patch: Partial<Partner>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
    setMessage(null);
  }

  function move(index: number, direction: -1 | 1) {
    setRows((current) => {
      const next = [...current];
      const swap = index + direction;
      if (swap < 0 || swap >= next.length) return current;
      [next[index], next[swap]] = [next[swap], next[index]];
      return next;
    });
    setMessage(null);
  }

  function askLogo(id: string) {
    targetId.current = id;
    fileInput.current?.click();
  }

  async function onLogoPicked(files: FileList | null) {
    const file = files?.[0];
    const id = targetId.current;
    if (!file || !id) return;
    setUploadingId(id);
    setMessage(null);
    try {
      const { file: ready } = await compressImage(file);
      const form = new FormData();
      form.append("file", ready);
      const result = await uploadPartnerLogoAction(form);
      if (result.url) {
        update(id, { logoUrl: result.url });
        setMessage({ ok: true, body: text("partenaires/televerser") });
      } else {
        setMessage({ ok: false, body: result.error ?? text("partenaires/probleme") });
      }
    } catch (cause) {
      setMessage({
        ok: false,
        body: cause instanceof Error ? cause.message : text("partenaires/probleme"),
      });
    } finally {
      setUploadingId(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function save() {
    const cleaned = rows
      .map((row) => ({ ...row, name: row.name.trim() }))
      .filter((row) => row.name.length > 0);
    if (cleaned.length === 0) {
      setMessage({ ok: false, body: text("partenaires/vide") });
      return;
    }
    startTransition(async () => {
      const result = await savePartnersAction(cleaned);
      if (result.error) {
        setMessage({ ok: false, body: result.error });
        return;
      }
      setRows(cleaned);
      setMessage({ ok: true, body: result.ok ?? text("partenaires/enregistre") });
    });
  }

  const input =
    "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-brand";
  const small =
    "grid size-8 place-items-center rounded-lg border border-line text-muted transition hover:border-brand hover:text-brand-dark disabled:opacity-40";

  return (
    <div className="space-y-3">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => void onLogoPicked(event.target.files)}
      />

      {rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
          {text("partenaires/vide")}
        </p>
      )}

      {rows.map((row, index) => (
        <div
          key={row.id}
          className="rounded-xl border border-line bg-surface p-3 sm:grid sm:grid-cols-[auto_1fr_1fr_auto] sm:items-center sm:gap-3"
        >
          {/* Logo */}
          <button
            type="button"
            onClick={() => askLogo(row.id)}
            className="mb-2 flex items-center gap-2 sm:mb-0"
            title={text("partenaires/logo")}
          >
            {row.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={row.logoUrl}
                alt={row.name || text("partenaires/logo")}
                className="size-11 rounded-lg border border-line object-cover"
              />
            ) : (
              <span className="grid size-11 place-items-center rounded-lg border border-dashed border-line text-lg text-muted">
                {flag(row.country)}
              </span>
            )}
            <span className="text-[11px] text-muted">
              {uploadingId === row.id
                ? "…"
                : text("partenaires/televerser")}
            </span>
          </button>

          {/* Nom */}
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-muted">
              {text("partenaires/nom")}
            </span>
            <input
              className={input}
              value={row.name}
              maxLength={80}
              onChange={(event) => update(row.id, { name: event.target.value })}
            />
          </label>

          {/* Pays */}
          <label className="mt-2 block sm:mt-0">
            <span className="mb-1 block text-[11px] font-medium text-muted">
              {text("partenaires/pays")}
            </span>
            <select
              className={input}
              value={row.country}
              onChange={(event) => update(row.id, { country: event.target.value })}
            >
              <optgroup label="Afrique">
                {african.map((country) => (
                  <option key={country.code} value={country.code}>
                    {flag(country.code)} {country.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="—">
                {others.map((country) => (
                  <option key={country.code} value={country.code}>
                    {flag(country.code)} {country.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          {/* Actions */}
          <div className="mt-3 flex items-center gap-1.5 sm:mt-0 sm:justify-end">
            <label
              className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1.5 text-[11px] text-muted"
              title={text("partenaires/actif")}
            >
              <input
                type="checkbox"
                checked={row.active}
                onChange={(event) =>
                  update(row.id, { active: event.target.checked })
                }
                className="size-3.5 accent-[#2fe084]"
              />
              {text("partenaires/actif")}
            </label>
            <button
              type="button"
              className={small}
              disabled={index === 0}
              onClick={() => move(index, -1)}
              aria-label={text("partenaires/monter")}
            >
              ↑
            </button>
            <button
              type="button"
              className={small}
              disabled={index === rows.length - 1}
              onClick={() => move(index, 1)}
              aria-label={text("partenaires/descendre")}
            >
              ↓
            </button>
            <button
              type="button"
              className={small}
              onClick={() => {
                setRows((current) => current.filter((r) => r.id !== row.id));
                setMessage(null);
              }}
              aria-label={text("partenaires/supprimer")}
            >
              ✕
            </button>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setRows((current) => [...current, blankPartner()]);
            setMessage(null);
          }}
          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-foreground transition hover:border-brand/60"
        >
          + {text("partenaires/ajouter")}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-dark disabled:opacity-60"
        >
          {pending ? "…" : text("partenaires/enregistrer")}
        </button>
        {message && (
          <span
            className={
              message.ok
                ? "text-xs font-medium text-brand"
                : "text-xs font-medium text-rose-400"
            }
          >
            {message.body}
          </span>
        )}
      </div>
    </div>
  );
}
