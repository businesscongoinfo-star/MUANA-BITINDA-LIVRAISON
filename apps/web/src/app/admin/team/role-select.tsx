"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Role } from "@mb/shared";
import { useDictionary } from "@/lib/i18n/client";

/**
 * Choix du rôle, en liste repliable.
 *
 * Dix-huit rôles affichés en grille de boutons remplissaient la moitié de la
 * fiche et repoussaient le reste du formulaire hors de l'écran. Ici, le champ
 * fermé montre le rôle retenu et sa définition ; ouvert, il liste les rôles
 * avec une recherche, filtrée à la frappe. Le rôle reste envoyé dans un champ
 * caché : le formulaire n'a pas changé de contrat.
 */
export function RoleSelect({
  name,
  value,
  onChange,
  roles,
  label = "Rôle",
  required,
}: {
  name: string;
  value: Role;
  onChange: (role: Role) => void;
  roles: Role[];
  label?: string;
  required?: boolean;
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

  const { t } = useDictionary();
  const roleLabels = t.admin.roles;
  const roleDescriptions = t.admin.roleDescriptions;

  // Le filtre porte sur ce qui est **affiché** : chercher « chauffeur » en
  // français ne doit pas échouer quand l'interface est en anglais.
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return roles;
    return roles.filter(
      (role) =>
        roleLabels[role].toLowerCase().includes(needle) ||
        roleDescriptions[role].toLowerCase().includes(needle),
    );
  }, [query, roles, roleLabels, roleDescriptions]);

  return (
    <div className="relative" ref={boxRef}>
      <input type="hidden" name={name} value={value} required={required} />
      <p className="text-xs font-medium text-muted">{label}</p>

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {roleLabels[value]}
          </span>
          <span className="block truncate text-[11px] text-muted">
            {roleDescriptions[value]}
          </span>
        </span>
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M5 7.5 10 12.5 15 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-line bg-surface shadow-lg">
          <div className="border-b border-line p-2">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text("team/rechercher-un-role")}
              className="h-9 w-full rounded-md border border-line bg-surface px-2.5 text-xs outline-none focus:border-brand"
            />
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto p-1">
            {results.map((role) => {
              const selected = role === value;
              return (
                <li key={role}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(role);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`w-full rounded-md px-2.5 py-1.5 text-left transition-colors ${
                      selected
                        ? "bg-brand-soft text-brand-dark"
                        : "hover:bg-black/[0.04]"
                    }`}
                  >
                    <span className="block text-xs font-semibold">
                      {roleLabels[role]}
                    </span>
                    <span className="block text-[11px] text-muted">
                      {roleDescriptions[role]}
                    </span>
                  </button>
                </li>
              );
            })}
            {results.length === 0 && (
              <li className="px-2.5 py-3 text-center text-xs text-muted">
                {text("team/aucun-role-ne-correspond")}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
