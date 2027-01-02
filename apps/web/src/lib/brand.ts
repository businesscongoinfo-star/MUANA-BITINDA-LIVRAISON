/**
 * Nom et logo de la plateforme, réglés dans l'espace administrateur.
 *
 * Les dictionnaires et les écrans sont écrits avec le nom d'origine ; il est
 * remplacé à l'affichage par celui des Réglages. Une seule entreprise par
 * installation : la valeur est partagée par tout le site. Le serveur la charge
 * avec la langue (`currentLocale`), le navigateur la reçoit de `LocaleProvider`.
 */
const DEFAULT_NAME = "NATAPHIL GLOBAL LOGISTICS";
const DEFAULT_SHORT = "NATAPHIL";

export type Brand = {
  name: string;
  /** Nom court : barre du haut, icône du téléphone. */
  short: string;
  /** Empreinte du logo enregistré ; vide = logo d'origine. */
  logoVersion: string;
};

export const DEFAULT_BRAND: Brand = {
  name: DEFAULT_NAME,
  short: DEFAULT_SHORT,
  logoVersion: "",
};

let current = DEFAULT_BRAND;
let version = 0;

export const brand = (): Brand => current;

export function setBrand(next: Brand): void {
  if (
    next.name === current.name &&
    next.short === current.short &&
    next.logoVersion === current.logoVersion
  ) {
    return;
  }
  current = next;
  version += 1;
}

/** Nom court : celui choisi, sinon le premier mot du nom complet. */
export function makeBrand(input: {
  brandName?: string;
  shortName?: string;
  logoVersion?: string;
}): Brand {
  const name = input.brandName?.trim() || DEFAULT_NAME;
  return {
    name,
    short: input.shortName?.trim() || name.split(/\s+/)[0] || DEFAULT_SHORT,
    logoVersion: input.logoVersion ?? "",
  };
}

/** Logo enregistré, ou `null` quand celui d'origine sert encore. */
export const logoUrl = ({ logoVersion }: Brand = current): string | null =>
  logoVersion ? `/api-proxy/site/logo?v=${encodeURIComponent(logoVersion)}` : null;

/** Fin du nom complet, affichée sous le nom court (« Global Logistics »). */
export function brandRest({ name, short }: Brand = current): string {
  if (!name.toLowerCase().startsWith(`${short.toLowerCase()} `)) {
    return name === short ? "" : name;
  }
  const rest = name.slice(short.length).trim();
  return rest === rest.toUpperCase()
    ? rest.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase())
    : rest;
}

const isDefault = () => current.name === DEFAULT_NAME && current.short === DEFAULT_SHORT;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let pattern: { version: number; regex: RegExp } | null = null;

/**
 * Noms à reconnaître, le plus long d'abord. Le nom choisi en fait partie : un
 * texte déjà traité, ou un nom proche de celui d'origine, reste tel quel.
 */
function names(): RegExp {
  if (pattern?.version !== version) {
    const list = [DEFAULT_NAME, DEFAULT_SHORT, current.name, current.short]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join("|");
    pattern = { version, regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, "gu") };
  }
  return pattern.regex;
}

/** Remplace le nom d'origine dans un texte du site. */
export function branded(text: string): string {
  if (isDefault() || !text.includes(DEFAULT_SHORT)) return text;
  return text.replace(names(), (found) =>
    found === DEFAULT_NAME ? current.name : found === DEFAULT_SHORT ? current.short : found,
  );
}

const cache = new WeakMap<object, { version: number; value: unknown }>();

/** Même remplacement dans tout un dictionnaire, calculé une fois par nom. */
export function brandedTree<T extends object>(source: T): T {
  if (isDefault()) return source;
  const known = cache.get(source);
  if (known?.version === version) return known.value as T;
  const value = walk(source) as T;
  cache.set(source, { version, value });
  return value;
}

function walk(node: unknown): unknown {
  if (typeof node === "string") return branded(node);
  if (Array.isArray(node)) return node.map(walk);
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value)]));
  }
  return node;
}
