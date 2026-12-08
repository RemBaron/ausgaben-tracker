import type { Category, Kind, Source, Transaction } from './types';
import { addMonths } from '../lib/dates';
import { normalizeText } from './rules';

export type CatMap = Map<string, Category>;

export function catMap(categories: Category[]): CatMap {
  return new Map(categories.map((c) => [c.id, c]));
}

/** Zählt die Buchung in Summen? (Umbuchungen, Sparplan, Bargeldabhebung nicht) */
export function isCounted(t: Transaction, cats: CatMap): boolean {
  return !cats.get(t.categoryId)?.excluded;
}

export interface Totals {
  expense: number;
  income: number;
  balance: number;
  count: number;
}

export function totals(txs: Transaction[], cats: CatMap): Totals {
  let expense = 0;
  let income = 0;
  let count = 0;
  for (const t of txs) {
    if (!isCounted(t, cats)) continue;
    count++;
    if (t.kind === 'expense') expense += t.eurMinor;
    else income += t.eurMinor;
  }
  return { expense, income, balance: income - expense, count };
}

export interface CategorySum {
  category: Category | undefined;
  categoryId: string;
  sum: number;
  count: number;
}

export function byCategory(txs: Transaction[], cats: CatMap, kind: Kind): CategorySum[] {
  const m = new Map<string, CategorySum>();
  for (const t of txs) {
    if (t.kind !== kind || !isCounted(t, cats)) continue;
    const e = m.get(t.categoryId) ?? { category: cats.get(t.categoryId), categoryId: t.categoryId, sum: 0, count: 0 };
    e.sum += t.eurMinor;
    e.count++;
    m.set(t.categoryId, e);
  }
  return [...m.values()].sort((a, b) => b.sum - a.sum);
}

export interface MonthPoint {
  month: string;
  expense: number;
  income: number;
}

export function monthlySeries(txs: Transaction[], cats: CatMap, endMonth: string, n: number): MonthPoint[] {
  const points: MonthPoint[] = [];
  const idx = new Map<string, MonthPoint>();
  for (let i = n - 1; i >= 0; i--) {
    const p = { month: addMonths(endMonth, -i), expense: 0, income: 0 };
    points.push(p);
    idx.set(p.month, p);
  }
  for (const t of txs) {
    const p = idx.get(t.date.slice(0, 7));
    if (!p || !isCounted(t, cats)) continue;
    if (t.kind === 'expense') p.expense += t.eurMinor;
    else p.income += t.eurMinor;
  }
  return points;
}

// ---------- Budgets ----------

export interface BudgetStatus {
  category: Category;
  budget: number;
  spent: number;
  /** 0..∞ (1 = 100 %) */
  ratio: number;
  level: 'ok' | 'warn' | 'over';
}

/** Budget-Auslastung aller Kategorien mit Monatsbudget für die übergebenen Buchungen (ein Monat). */
export function budgetStatus(monthTxs: Transaction[], categories: Category[]): BudgetStatus[] {
  const spentBy = new Map<string, number>();
  for (const t of monthTxs) {
    if (t.kind === 'expense') spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.eurMinor);
  }
  return categories
    .filter((c) => c.kind === 'expense' && !c.archived && (c.budgetMinor ?? 0) > 0)
    .map((c) => {
      const budget = c.budgetMinor!;
      const spent = spentBy.get(c.id) ?? 0;
      const ratio = spent / budget;
      return { category: c, budget, spent, ratio, level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' } as BudgetStatus;
    })
    .sort((a, b) => b.ratio - a.ratio);
}

// ---------- Filter ----------

export type Period = 'month' | 'year' | 'all' | 'range';

export interface Filter {
  period: Period;
  month: string; // YYYY-MM
  year: string; // YYYY
  from: string;
  to: string;
  kind: 'all' | Kind;
  categoryIds: string[];
  currency: string; // 'all' oder ISO
  source: 'all' | 'manual' | 'import';
  account: string; // 'all' oder Name
  q: string;
}

export function sourceMatches(s: Source, f: Filter['source']): boolean {
  if (f === 'all') return true;
  if (f === 'manual') return s === 'manual';
  return s !== 'manual';
}

export function applyFilter(txs: Transaction[], f: Filter, cats: CatMap, merchantName?: (raw: string) => string): Transaction[] {
  const q = normalizeText(f.q);
  const catSet = new Set(f.categoryIds);
  return txs.filter((t) => {
    if (f.period === 'month' && !t.date.startsWith(f.month)) return false;
    if (f.period === 'year' && !t.date.startsWith(f.year)) return false;
    if (f.period === 'range' && ((f.from && t.date < f.from) || (f.to && t.date > f.to))) return false;
    if (f.kind !== 'all' && t.kind !== f.kind) return false;
    if (catSet.size && !catSet.has(t.categoryId)) return false;
    if (f.currency !== 'all' && t.currency !== f.currency) return false;
    if (!sourceMatches(t.source, f.source)) return false;
    if (f.account !== 'all' && t.account !== f.account) return false;
    if (q) {
      const hay = normalizeText(
        `${t.merchant} ${merchantName ? merchantName(t.merchant) : ''} ${t.description} ${t.notes} ${t.tags.join(' ')} ${cats.get(t.categoryId)?.name ?? ''} ${t.account}`
      );
      if (!q.split(' ').every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Neueste zuerst, bei gleichem Datum zuletzt erfasste zuerst. */
export function sortTx(txs: Transaction[]): Transaction[] {
  return [...txs].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

export type GroupBy = 'day' | 'month' | 'category' | 'currency' | 'source' | 'account';

export interface Group {
  key: string;
  label: string;
  items: Transaction[];
  expense: number;
  income: number;
}

export function groupTx(
  txs: Transaction[],
  by: GroupBy,
  cats: CatMap,
  labelFor: (by: GroupBy, key: string) => string
): Group[] {
  const map = new Map<string, Group>();
  for (const t of txs) {
    let key: string;
    switch (by) {
      case 'day':
        key = t.date;
        break;
      case 'month':
        key = t.date.slice(0, 7);
        break;
      case 'category':
        key = t.categoryId;
        break;
      case 'currency':
        key = t.currency;
        break;
      case 'source':
        key = t.source === 'manual' ? 'manual' : 'import';
        break;
      case 'account':
        key = t.account || '—';
        break;
    }
    let g = map.get(key);
    if (!g) {
      g = { key, label: labelFor(by, key), items: [], expense: 0, income: 0 };
      map.set(key, g);
    }
    g.items.push(t);
    if (isCounted(t, cats)) {
      if (t.kind === 'expense') g.expense += t.eurMinor;
      else g.income += t.eurMinor;
    }
  }
  const groups = [...map.values()];
  if (by === 'day' || by === 'month') groups.sort((a, b) => (a.key < b.key ? 1 : -1));
  else groups.sort((a, b) => b.expense + b.income - (a.expense + a.income));
  return groups;
}
