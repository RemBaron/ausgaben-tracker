import Dexie, { type Table } from 'dexie';
import type {
  Category,
  FallbackRate,
  FxCacheEntry,
  ImportBatch,
  ImportProfile,
  MerchantAlias,
  Recurring,
  Rule,
  Template,
  Transaction
} from '../domain/types';
import { defaultCategories, defaultRules } from '../domain/defaults';

export interface MetaEntry {
  key: string;
  value: unknown;
}

export class AppDB extends Dexie {
  transactions!: Table<Transaction, string>;
  categories!: Table<Category, string>;
  rules!: Table<Rule, string>;
  fxCache!: Table<FxCacheEntry, string>;
  fallbackRates!: Table<FallbackRate, string>;
  importProfiles!: Table<ImportProfile, string>;
  importBatches!: Table<ImportBatch, string>;
  meta!: Table<MetaEntry, string>;
  recurring!: Table<Recurring, string>;
  templates!: Table<Template, string>;
  merchantAliases!: Table<MerchantAlias, string>;

  constructor() {
    super('ausgaben-tracker');
    this.version(1).stores({
      transactions: 'id, date, kind, categoryId, currency, source, account, importHash, importBatchId',
      categories: 'id, kind, order',
      rules: 'id, order',
      fxCache: 'key, currency, date',
      fallbackRates: 'currency',
      importProfiles: 'id, signature',
      importBatches: 'id, importedAt',
      meta: 'key'
    });
    // v2: wiederkehrende Buchungen (bestehende Daten bleiben unverändert erhalten)
    this.version(2).stores({
      transactions: 'id, date, kind, categoryId, currency, source, account, importHash, importBatchId, recurringId',
      recurring: 'id, nextDate'
    });
    // v3: Favoriten und Händler-Zuordnungen (bestehende Daten bleiben unverändert erhalten)
    this.version(3).stores({
      templates: 'id, order',
      merchantAliases: 'key'
    });

    // Erststart: Standardkategorien und -regeln anlegen
    this.on('populate', (tx) => {
      tx.table('categories').bulkAdd(defaultCategories());
      tx.table('rules').bulkAdd(defaultRules());
    });
  }
}

export const db = new AppDB();

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const e = await db.meta.get(key);
  return e === undefined ? fallback : (e.value as T);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/** Browser bitten, die Daten nicht automatisch zu löschen. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* ignore */
  }
  return false;
}
