"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconArrowRight, IconSearch } from "@/components/icons";
import type { Dictionary } from "@/lib/i18n";

/**
 * Champ de suivi de l'accueil.
 *
 * Il n'affiche **aucune donnée** lui-même : il conduit à `/suivi`, la page qui
 * interroge l'API publique de suivi. C'est volontaire — une page d'accueil
 * indexable ne doit pas afficher de coordonnées de client, et le suivi vérifié
 * demande les 4 derniers chiffres du téléphone (protection contre l'énumération
 * des numéros MB-…).
 */
export function TrackForm({
  t,
  id = "tracking-accueil",
}: {
  /** Libellés du bloc de suivi : le formulaire ne fixe aucun texte. */
  t: Dictionary["track"];
  id?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const tracking = value.trim().toUpperCase();
    router.push(
      tracking ? `/suivi?numero=${encodeURIComponent(tracking)}` : "/suivi",
    );
  }

  return (
    <form
      onSubmit={submit}
      /* Champ au-dessus, bouton en dessous : dans le panneau de suivi du héros
       * (colonne de ~430 px), un bouton sur la même ligne que le champ
       * tronquait le texte d'invite. Le bouton pleine largeur se lit mieux. */
      className="flex flex-col gap-2"
    >
      <label className="sr-only" htmlFor={id}>
        {t.label}
      </label>
      <div className="relative">
        <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          id={id}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t.placeholder}
          autoComplete="off"
          spellCheck={false}
          className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <button
        type="submit"
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent px-4 text-sm font-semibold text-brand-dark transition-colors hover:brightness-105"
      >
        {t.submit}
        <IconArrowRight className="size-4" />
      </button>
    </form>
  );
}
