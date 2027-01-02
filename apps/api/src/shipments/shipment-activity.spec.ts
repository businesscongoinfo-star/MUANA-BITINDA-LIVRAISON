import { describe, expect, it } from 'vitest';
import { shipmentActivity } from './shipment-activity.js';

const now = Date.parse('2026-06-30T12:00:00Z');
const at = (iso: string) => new Date(iso);

describe('activité des colis', () => {
  it('compte par jour, compare aux trente jours d’avant et repère les retards', () => {
    const activity = shipmentActivity(
      [
        { status: 'PENDING', price: 10, createdAt: at('2026-06-30T08:00:00Z') },
        // 23 h 30 UTC, déjà le lendemain à Brazzaville.
        { status: 'PENDING', price: 5, currency: 'XAF', createdAt: at('2026-06-28T23:30:00Z') },
        {
          status: 'DELIVERED',
          price: 7,
          createdAt: at('2026-05-20T08:00:00Z'),
          deliveredAt: at('2026-06-10T08:00:00Z'),
        },
        { status: 'CANCELLED', price: 99, createdAt: at('2026-06-29T08:00:00Z') },
        {
          status: 'IN_TRANSIT',
          price: 3,
          createdAt: at('2025-01-01T08:00:00Z'),
          expectedAt: at('2026-06-29T08:00:00Z'),
        },
        { status: 'IN_TRANSIT', createdAt: 'illisible', expectedAt: at('2026-06-30T20:00:00Z') },
      ],
      now,
    );
    expect(activity.daily).toHaveLength(30);
    expect(activity.daily[0].date).toBe('2026-06-01');
    expect(activity.daily.at(-1)).toEqual({ date: '2026-06-30', created: 1, delivered: 0 });
    expect(activity.daily.at(-2)).toEqual({ date: '2026-06-29', created: 1, delivered: 0 });
    expect(activity.recent).toEqual({ created: 2, delivered: 1, revenues: { USD: 10, XAF: 5 } });
    expect(activity.previous).toEqual({ created: 1, delivered: 0, revenues: { USD: 7 } });
    expect(activity.late).toBe(1);
  });
});
