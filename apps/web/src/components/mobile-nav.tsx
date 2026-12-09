"use client";

import Link from "next/link";
import { useState } from "react";
import { IconClose, IconMenu } from "./icons";

type Item = { href: string; label: string; key: string; hint: string };

export function MobileNav({
  items,
  active,
  phone,
  labels,
}: {
  items: Item[];
  active?: string;
  /** Numéro publié depuis Réglages (voir `SiteHeader`). */
  phone: string;
  /** Libellés d'accessibilité, dans la langue de la vitrine. */
  labels: { open: string; close: string; call: string };
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="xl:hidden">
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
        <div className="fixed inset-x-0 top-14 z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-line bg-surface p-4 shadow-lg sm:top-16 sm:max-h-[calc(100dvh-4rem)]">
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
                  <span className="text-sm font-semibold">{item.label}</span>
                  <span className="text-[11px] text-muted">{item.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
          <a
            href={`tel:${phone.replace(/[^\d+]/g, "")}`}
            className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-muted"
          >
            {labels.call} · {phone}
          </a>
        </div>
      )}
    </div>
  );
}
