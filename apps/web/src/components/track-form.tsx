"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconArrowRight, IconSearch } from "@/components/icons";

/**
 * Champ de suivi de l'accueil.
 *
 * Il n'affiche **aucune donnée** lui-même : il conduit à `/suivi`, la page qui
 * interroge l'API publique de suivi. C'est volontaire — une page d'accueil
 * indexable ne doit pas afficher de coordonnées de client, et le suivi vérifié
 * demande les 4 derniers chiffres du téléphone (protection contre l'énumération
 * des numéros MB-…).
 */
export function TrackForm({ compact = false }: { compact?: boolean }) {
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
      className={`flex flex-col gap-2 ${compact ? "" : "sm:flex-row"}`}
    >
      <label className="sr-only" htmlFor="tracking-accueil">
        Numéro de suivi
      </label>
      <div className="relative flex-1">
        <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          id="tracking-accueil"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Entrez votre numéro de suivi (MB-…)"
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-xl border border-line bg-surface py-3 pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <button
        type="submit"
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-brand-dark transition-colors hover:brightness-105"
      >
        Suivre mon expédition
        <IconArrowRight className="size-4" />
      </button>
    </form>
  );
}
