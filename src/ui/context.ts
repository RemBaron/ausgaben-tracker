import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Category, Kind, Rule, Transaction } from '../domain/types';
import type { CatMap, Filter } from '../domain/stats';
import { currentMonth } from '../lib/dates';

export type Tab = 'home' | 'list' | 'import' | 'more';

export interface AppCtx {
  txs: Transaction[];
  loaded: boolean;
  categories: Category[];
  cats: CatMap;
  rules: Rule[];
  openEditor: (opts?: { tx?: Transaction; kind?: Kind }) => void;
  go: (tab: Tab) => void;
  listFilter: Filter;
  setListFilter: (f: Filter) => void;
  lockNow: () => void;
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

export function defaultFilter(): Filter {
  const m = currentMonth();
  return {
    period: 'month',
    month: m,
    year: m.slice(0, 4),
    from: '',
    to: '',
    kind: 'all',
    categoryIds: [],
    currency: 'all',
    source: 'all',
    account: 'all',
    q: ''
  };
}
