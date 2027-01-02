export type SearchParams = {
  period?: string;
  from?: string;
  to?: string;
  agency?: string;
  currency?: string;
};

const iso = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * Bornes `from`/`to` (jours inclus) selon la période choisie.
 *
 * Une saisie manuelle des deux dates prime sur le raccourci.
 */
export function resolveRange(params: SearchParams): { from?: string; to?: string } {
  if (params.from || params.to) {
    return { from: params.from || undefined, to: params.to || undefined };
  }
  const today = new Date();
  // Le filtre affiché par défaut est « 30 jours » : les montants le suivent.
  switch (params.period ?? "30") {
    case "today":
      return { from: iso(today), to: iso(today) };
    case "7": {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: iso(start), to: iso(today) };
    }
    case "30": {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { from: iso(start), to: iso(today) };
    }
    case "year":
      return { from: `${today.getFullYear()}-01-01`, to: iso(today) };
    default:
      return {};
  }
}
