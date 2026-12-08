import { describe, expect, it } from 'vitest';
import { dueDates, monthlyEquivalent, nextOccurrence } from '../src/domain/recurring';
import { budgetStatus } from '../src/domain/stats';
import { defaultCategories } from '../src/domain/defaults';
import type { Transaction } from '../src/domain/types';

describe('nextOccurrence', () => {
  it('monatlich hält den Ankertag (31. → Monatsende)', () => {
    expect(nextOccurrence('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(nextOccurrence('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(nextOccurrence('2028-01-31', 'monthly', 31)).toBe('2028-02-29');
  });
  it('wöchentlich, vierteljährlich, jährlich', () => {
    expect(nextOccurrence('2026-12-29', 'weekly', 29)).toBe('2027-01-05');
    expect(nextOccurrence('2026-11-15', 'quarterly', 15)).toBe('2027-02-15');
    expect(nextOccurrence('2028-02-29', 'yearly', 29)).toBe('2029-02-28');
  });
});

describe('dueDates', () => {
  const base = { interval: 'monthly' as const, anchorDay: 1, active: true };
  it('holt verpasste Termine nach', () => {
    const r = dueDates({ ...base, nextDate: '2026-10-01' }, '2026-12-08');
    expect(r.dates).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(r.next).toBe('2027-01-01');
  });
  it('respektiert Enddatum und Pause', () => {
    expect(dueDates({ ...base, nextDate: '2026-10-01', endDate: '2026-11-15' }, '2026-12-08').dates).toEqual(['2026-10-01', '2026-11-01']);
    expect(dueDates({ ...base, nextDate: '2026-10-01', active: false }, '2026-12-08').dates).toEqual([]);
  });
  it('nichts fällig in der Zukunft', () => {
    expect(dueDates({ ...base, nextDate: '2027-01-01' }, '2026-12-08').dates).toEqual([]);
  });
});

describe('Budgets', () => {
  it('berechnet Auslastung und Stufen', () => {
    const cats = defaultCategories().map((c) =>
      c.id === 'lebensmittel' ? { ...c, budgetMinor: 30000 } : c.id === 'restaurant' ? { ...c, budgetMinor: 10000 } : c
    );
    const tx = (categoryId: string, eurMinor: number): Transaction =>
      ({ id: Math.random().toString(), kind: 'expense', categoryId, eurMinor, date: '2026-12-01' }) as Transaction;
    const s = budgetStatus([tx('lebensmittel', 25000), tx('restaurant', 12000)], cats);
    expect(s.map((x) => [x.category.id, x.level])).toEqual([
      ['restaurant', 'over'],
      ['lebensmittel', 'warn']
    ]);
  });
  it('Monatsäquivalent', () => {
    expect(monthlyEquivalent(1200, 'yearly')).toBe(100);
    expect(monthlyEquivalent(300, 'quarterly')).toBe(100);
  });
});
