/** Convertit une valeur numérique (nombre ou chaîne) en `number | null`. */
export const decimal = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Pagination normalisée depuis la query string. */
export function parsePagination(page?: string, pageSize?: string) {
  const p = Math.max(1, Number.parseInt(page ?? '1', 10) || 1);
  const size = Math.min(100, Math.max(1, Number.parseInt(pageSize ?? '20', 10) || 20));
  return { page: p, pageSize: size, skip: (p - 1) * size, take: size };
}

/** Enveloppe standard des réponses paginées. */
export function paginated<T>(items: T[], total: number, page: number, pageSize: number) {
  return {
    data: items,
    meta: {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}
