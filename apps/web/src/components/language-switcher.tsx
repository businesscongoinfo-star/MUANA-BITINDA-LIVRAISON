"use client";

import { useEffect, useState, useTransition } from "react";
import {
  LOCALES,
  LOCALE_LABELS,
  LOCALE_SHORT,
  isLocale,
  type Locale,
} from "@mb/shared";
import { LOCALE_TAGS } from "@mb/shared";
import { chooseLocale } from "@/app/set-locale";
import { IconGlobe } from "./icons";

/**
 * Sélecteur de langue de la vitrine.
 *
 * Trois boutons, pas de menu déroulant : le choix tient dans la barre sans
 * cacher l'information derrière un clic de plus, et la langue active se lit
 * d'un coup d'œil (pastille pleine).
 *
 * Le choix est écrit dans un cookie par une action serveur, puis la page est
 * revalidée : les textes arrivent déjà traduits dans le HTML, sans écran
 * « chargement » ni bascule côté navigateur.
 */
export function LanguageSwitcher({
  locale,
  siteDefault,
  compact = false,
}: {
  locale: Locale;
  /** Langue du réglage : sert d'infobulle au retour « site ». */
  siteDefault: string;
  compact?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useState<Locale>(locale);

  /**
   * Aligne l'attribut `lang` du document sur la langue réellement affichée.
   *
   * Le `<html lang>` de `layout.tsx` ne peut pas dépendre d'un cookie sans
   * rendre tout le site dynamique : il reste donc à `fr` dans le HTML initial,
   * et le sélecteur le corrige dès l'hydratation. Sans cela, un lecteur d'écran
   * prononcerait l'anglais avec les règles du français.
   */
  useEffect(() => {
    document.documentElement.lang = LOCALE_TAGS[current];
  }, [current]);

  // Le réglage du site est rappelé en infobulle : le visiteur sait ce qu'il
  // retrouve s'il ne choisit rien.
  const siteDefaultLabel = isLocale(siteDefault)
    ? `${LOCALE_LABELS[current]} · ${LOCALE_LABELS[siteDefault]}`
    : LOCALE_LABELS[current];

  const apply = (next: Locale) => {
    if (next === current) return;
    setCurrent(next);
    startTransition(() => {
      void chooseLocale(next);
    });
  };

  return (
    <div
      className={`flex items-center rounded-lg border border-line bg-surface p-0.5 ${
        pending ? "opacity-70" : ""
      }`}
      role="group"
      aria-label={LOCALE_LABELS[current]}
      /* Le libellé complet reste lisible au lecteur d'écran, même quand la
         barre est réduite aux deux lettres. */
      title={siteDefaultLabel}
    >
      <IconGlobe className="ml-1 mr-0.5 hidden size-3.5 shrink-0 text-muted sm:block" />
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => apply(code)}
          aria-pressed={current === code}
          lang={code}
          className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors ${
            current === code
              ? "bg-brand text-white"
              : "text-muted hover:bg-black/[0.04] hover:text-foreground"
          }`}
        >
          {compact ? LOCALE_SHORT[code] : code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
