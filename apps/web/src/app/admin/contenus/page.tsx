import Link from "next/link";
import { getContentOverrides, getProfile, type Profile } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { dictionary } from "@/lib/i18n";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { ContenusForm } from "./contenus-form";
import {
  CONTENT_LOCALES,
  type ContentLocale,
} from "./content-keys";

export const instant = false;

/** Rôles qui éditent les contenus publics (miroir de `settings.manage`). */
const EDIT_ROLES = new Set(["SUPER_ADMIN", "ADMIN"]);

/**
 * Contenus publics de l'accueil.
 *
 * Le super administrateur modifie ici les textes de la vitrine (titre,
 * accroche, boutons) pour les trois langues — sans redéploiement et sans
 * toucher au code. Les autres rôles revoient un panneau d'accès explicite.
 */
export default async function ContenusPage() {
  const session = await readSession();

  let profile: Profile | null = null;
  try {
    profile = await getProfile(session);
  } catch {
    // Sans profil, le panneau d'accès s'affiche — jamais d'erreur brute.
  }

  const allowed = Boolean(profile && EDIT_ROLES.has(profile.role));
  const content = await getContentOverrides();
  const current = await currentLocale();
  const text = adminText(current);

  if (!allowed) {
    return (
      <div className="max-w-lg">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("contenus/titre")}
        </h1>
        <div className="mt-5 rounded-xl border border-line bg-surface p-5">
          <p className="text-sm font-semibold">
            {text("contenus/acces-reserve")}
          </p>
          <p className="mt-1 text-xs text-muted">
            {text("contenus/acces-texte")}
          </p>
          <Link
            href="/admin"
            className="mt-4 inline-flex rounded-lg border border-line px-4 py-2 text-xs font-semibold text-foreground transition hover:border-brand hover:text-brand-dark"
          >
            {text("commun/retour")}
          </Link>
        </div>
      </div>
    );
  }

  // Textes d'origine, affichés en placeholder : ils servent de référence et
  // de valeur de repli à chaque champ vide.
  const defaults = Object.fromEntries(
    CONTENT_LOCALES.map((code) => {
      // Seules les valeurs chaînes du héros sont des champs éditables ; les
      // badges imbriqués (objets) n'ont pas à figurer ici.
      const flat: Record<string, string> = {};
      for (const [key, value] of Object.entries(dictionary(code).hero)) {
        if (typeof value === "string") flat[key] = value;
      }
      return [code, flat];
    }),
  ) as Record<ContentLocale, Record<string, string>>;

  return (
    <div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("contenus/titre")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {text("contenus/sous-titre")}
        </p>
      </div>

      <div className="mt-5 max-w-3xl">
        <ContenusForm
          content={content}
          defaults={defaults}
          initialLocale={
            (CONTENT_LOCALES as readonly string[]).includes(current)
              ? (current as ContentLocale)
              : "fr"
          }
        />
      </div>
    </div>
  );
}
