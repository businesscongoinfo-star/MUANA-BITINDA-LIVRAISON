"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { IconClose, IconMenu } from "./icons";

type Item = { href: string; label: string; key: string; hint: string };

export function MobileNav({
  items,
  active,
  phone,
  labels,
  language,
  theme,
}: {
  items: Item[];
  active?: string;
  /** Numéro publié depuis Réglages (voir `SiteHeader`). */
  phone: string;
  /** Libellés d'accessibilité, dans la langue de la vitrine. */
  labels: { open: string; close: string; call: string; language: string; theme: string };
  /**
   * Sélecteur de langue, rendu dans le tiroir sous 640 px.
   *
   * La barre du haut était pleine à 320 px (le bouton de menu débordait) :
   * la langue descend ici, où elle dispose de toute la largeur.
   */
  language?: ReactNode;
  /** Bascule de luminosité, sous le sélecteur de langue. */
  theme?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? labels.close : labels.open}
        className="grid size-10 place-items-center rounded-lg border border-line text-foreground"
      >
        {open ? (
          <IconClose className="size-5" />
        ) : (
          <IconMenu className="size-5" />
        )}
      </button>

      {open && (
        <div className="fixed inset-x-0 top-16 lg:top-[76px] z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-line bg-surface p-4 shadow-lg ">
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`flex flex-col rounded-xl px-3 py-3 ${
                    active === item.key
                      ? "bg-brand/10 text-brand-dark"
                      : "text-foreground hover:bg-black/[0.04]"
                  }`}
                >
                  <span className="text-base font-semibold">{item.label}</span>
                  <span className="line-clamp-1 text-sm text-muted">{item.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
          {language && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-line px-3 py-2">
              <span className="text-[13px] font-semibold text-muted">
                {labels.language}
              </span>
              {language}
            </div>
          )}
          {theme && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-line px-3 py-2">
              <span className="text-[13px] font-semibold text-muted">
                {labels.theme}
              </span>
              {theme}
            </div>
          )}
          <a
            href={`tel:${phone.replace(/[^\d+]/g, "")}`}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-muted"
          >
            {labels.call}, {phone}
          </a>
        </div>
      )}
    </div>
  );
}
