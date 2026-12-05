import { Prisma } from '../generated/prisma/client.js';

/** Convertit un Decimal Prisma en number pour la sérialisation JSON. */
export const decimal = (value: Prisma.Decimal | null): number | null =>
  value === null || value === undefined ? null : Number(value);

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
