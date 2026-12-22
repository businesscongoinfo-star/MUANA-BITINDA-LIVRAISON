"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  COUNTRIES,
  PRIORITY_COUNTRIES,
  getCountry,
  type Country,
} from "@mb/shared";
import { flag } from "@/lib/flag";
import { IconCheck, IconClose, IconPin, IconSearch } from "./icons";

const priority = PRIORITY_COUNTRIES.map((code) => getCountry(code)).filter(
  (country): country is Country => Boolean(country),
);

function matches(country: Country, needle: string) {
  const query = needle.trim().toLowerCase();
  if (!query) return true;
  return (
    country.code.toLowerCase() === query ||
    country.name.toLowerCase().includes(query) ||
    country.nameEn.toLowerCase().includes(query) ||
    country.phone.includes(query)
  );
}

export function CountrySelect({
  name,
  value,
  onChange,
  label,
  placeholder,
  required,
  allowAny = false,
  anyLabel,
  compact = false,
}: {
  name: string;
  value: string;
  onChange: (code: string) => void;
  label?: string;
  placeholder?: string;
  required?: boolean;
  /**
   * Ajoute une entrée « tous les pays », qui vaut `*`.
   *
   * Une grille tarifaire se décrit par corridor (`CG → CD`), mais aussi par
   * défaut (`CG → *` puis `* → *`). Sans cette entrée, il fallait taper `*`
   * à la main dans un champ de deux caractères — et personne ne le devine.
   */
  allowAny?: boolean;
  anyLabel?: string;
  /** Hauteur réduite (formulaires denses) : 36 px au lieu de 40. */
  compact?: boolean;
}) {
  const text = useAdminText();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const selected = getCountry(value);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const results = useMemo(() => COUNTRIES.filter((c) => matches(c, query)), [query]);
  const showPriority = !query.trim();

  return (
    <div className="relative" ref={boxRef}>
      <input type="hidden" name={name} value={value} required={required} />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className={`mt-1 flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-3 text-left outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 ${
          compact ? "h-9 text-xs" : "h-10 text-sm"
        }`}
      >
        {allowAny && value === "*" ? (
          <>
            <span aria-hidden className="text-base leading-none">
              🌍
            </span>
            <span className="truncate">{anyLabel ?? text("comm/tous-les-pays")}</span>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">*</span>
          </>
        ) : selected ? (
          <>
            <span aria-hidden className="text-base leading-none">
              {flag(selected.code)}
            </span>
            <span className="truncate">{selected.name}</span>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">
              {selected.code}
            </span>
          </>
        ) : (
          <span className="text-muted">{placeholder ?? text("comm/choisir-un-pays")}</span>
        )}
        <IconPin className="size-4 shrink-0 text-muted" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="relative border-b border-line p-2">
            <IconSearch className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text("comm/rechercher-un-pays")}
              className="h-9 w-full rounded-lg bg-black/[0.03] pl-8 pr-2 text-sm outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
            {allowAny && !query.trim() && (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={value === "*"}
                  onClick={() => {
                    onChange("*");
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                    value === "*" ? "bg-brand/10 text-brand-dark" : "hover:bg-black/[0.04]"
                  }`}
                >
                  <span aria-hidden className="text-base leading-none">
                    🌍
                  </span>
                  <span className="truncate">{anyLabel ?? text("comm/tous-les-pays")}</span>
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">*</span>
                  {value === "*" && <IconCheck className="size-4 shrink-0 text-brand" />}
                </button>
              </li>
            )}
            {showPriority && (
              <li className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Réseau prioritaire
              </li>
            )}
            {(showPriority ? priority : results).map((country) => (
              <li key={`p-${country.code}`}>
                <Option
                  country={country}
                  selected={country.code === value}
                  onSelect={() => {
                    onChange(country.code);
                    setOpen(false);
                    setQuery("");
                  }}
                />
              </li>
            ))}

            {showPriority && (
              <li className="mt-1 border-t border-line px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Tous les pays ({COUNTRIES.length})
              </li>
            )}
            {(showPriority ? results : []).map((country) => (
              <li key={country.code}>
                <Option
                  country={country}
                  selected={country.code === value}
                  onSelect={() => {
                    onChange(country.code);
                    setOpen(false);
                    setQuery("");
                  }}
                />
              </li>
            ))}

            {results.length === 0 && (
              <li className="px-3 py-6 text-center text-xs text-muted">
                Aucun pays ne correspond à « {query} ».
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function Option({
  country,
  selected,
  onSelect,
}: {
  country: Country;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
        selected ? "bg-brand/10 text-brand-dark" : "hover:bg-black/[0.04]"
      }`}
    >
      <span aria-hidden className="text-base leading-none">
        {flag(country.code)}
      </span>
      <span className="truncate">{country.name}</span>
      <span className="ml-auto shrink-0 font-mono text-[10px] text-muted">
        {country.phone}
      </span>
      {selected && <IconCheck className="size-4 shrink-0 text-brand" />}
    </button>
  );
}

/** Sélection multiple de pays (pays de travail d'un membre). */
export function CountryMultiSelect({
  name,
  value,
  onChange,
  placeholder,
}: {
  name: string;
  value: string[];
  onChange: (codes: string[]) => void;
  placeholder?: string;
}) {
  const text = useAdminText();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  const results = COUNTRIES.filter(
    (country) => matches(country, query) && !value.includes(country.code),
  ).slice(0, 60);

  const toggle = (code: string) => {
    onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
    setQuery("");
  };

  return (
    <div className="relative" ref={boxRef}>
      {value.map((code) => (
        <input key={code} type="hidden" name={name} value={code} />
      ))}
      <div className="mt-1 flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface p-1.5">
        {value.map((code) => {
          const country = getCountry(code);
          return (
            <span
              key={code}
              className="inline-flex items-center gap-1 rounded-md bg-brand/10 py-1 pl-2 pr-1 text-xs font-medium text-brand-dark"
            >
              <span aria-hidden>{flag(code)}</span>
              {country?.name ?? code}
              <button
                type="button"
                onClick={() => toggle(code)}
                aria-label={`Retirer ${country?.name ?? code}`}
                className="grid size-4 place-items-center rounded hover:bg-brand/20"
              >
                <IconClose className="size-3" />
              </button>
            </span>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-black/[0.04] hover:text-foreground"
        >
          + {placeholder ?? text("comm/ajouter-un-pays")}
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="border-b border-line p-2">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text("comm/rechercher")}
              className="h-9 w-full rounded-lg bg-black/[0.03] px-2 text-sm outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {results.map((country) => (
              <li key={country.code}>
                <button
                  type="button"
                  onClick={() => toggle(country.code)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-black/[0.04]"
                >
                  <span aria-hidden>{flag(country.code)}</span>
                  <span className="truncate">{country.name}</span>
                  <span className="ml-auto font-mono text-[10px] text-muted">
                    {country.code}
                  </span>
                </button>
              </li>
            ))}
            {results.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-muted">
                Aucun pays disponible.
              </li>
            )}
          </ul>
        </div>
      )}
      {value.length === 0 && (
        <p className="mt-1 text-[11px] text-muted">
          Aucun pays = accès à tous les pays.
        </p>
      )}
    </div>
  );
}
