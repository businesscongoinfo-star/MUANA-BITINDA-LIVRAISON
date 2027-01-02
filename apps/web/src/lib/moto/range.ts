/** Périodes des écrans de livraison, en jours de Brazzaville comme l'API. */
export const PERIODS = ["today", "7", "30", "month"] as const;
export type Period = (typeof PERIODS)[number];
export type RangeParams = { periode?: string; du?: string; au?: string };
export type Range = { from: string; to: string; period: Period | null };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const back = (day: string, count: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
};

export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Brazzaville" }).format(new Date());

export function rangeOf(params: RangeParams, fallback: Period = "today"): Range {
  const now = today();
  const from = params.du && DAY.test(params.du) ? params.du : null;
  const to = params.au && DAY.test(params.au) ? params.au : null;
  if (from || to) {
    const end = to ?? now;
    const start = from ?? end;
    return start <= end ? { from: start, to: end, period: null } : { from: end, to: start, period: null };
  }
  const period = PERIODS.find((item) => item === params.periode) ?? fallback;
  const start = { today: now, 7: back(now, 6), 30: back(now, 29), month: `${now.slice(0, 7)}-01` }[period];
  return { from: start, to: now, period };
}

export const rangeQuery = ({ from, to }: Range) => `from=${from}&to=${to}`;
