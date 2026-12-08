import type { Interval, Recurring } from './types';
import { ymd } from '../lib/dates';

export const INTERVALS: { value: Interval; label: string }[] = [
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'monthly', label: 'Monatlich' },
  { value: 'quarterly', label: 'Vierteljährlich' },
  { value: 'yearly', label: 'Jährlich' }
];

export function intervalLabel(i: Interval): string {
  return INTERVALS.find((x) => x.value === i)?.label ?? i;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Nächster Termin nach `date`. Monatsintervalle halten den Ankertag (31. → 28./30./31.). */
export function nextOccurrence(date: string, interval: Interval, anchorDay: number): string {
  const [y, m, d] = date.split('-').map(Number);
  if (interval === 'weekly') {
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  }
  const step = interval === 'monthly' ? 1 : interval === 'quarterly' ? 3 : 12;
  const idx = y * 12 + (m - 1) + step;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const day = Math.min(anchorDay, daysInMonth(ny, nm));
  return ymd(ny, nm, day)!;
}

/** Alle fälligen Termine ab `rec.nextDate` bis einschließlich `today` (max. 400 als Schutz). */
export function dueDates(rec: Pick<Recurring, 'nextDate' | 'interval' | 'anchorDay' | 'endDate' | 'active'>, today: string): { dates: string[]; next: string } {
  const dates: string[] = [];
  let cur = rec.nextDate;
  if (!rec.active) return { dates, next: cur };
  while (cur <= today && (!rec.endDate || cur <= rec.endDate) && dates.length < 400) {
    dates.push(cur);
    cur = nextOccurrence(cur, rec.interval, rec.anchorDay);
  }
  return { dates, next: cur };
}

/** Ungefährer Monatsbetrag (für die Summe aller Fixkosten). */
export function monthlyEquivalent(amount: number, interval: Interval): number {
  switch (interval) {
    case 'weekly':
      return (amount * 52) / 12;
    case 'monthly':
      return amount;
    case 'quarterly':
      return amount / 3;
    case 'yearly':
      return amount / 12;
  }
}
