/** Schreibzugriffe auf die Datenbank. */
import { db } from './db';
import type { ImportBatch, Kind, Transaction } from '../domain/types';
import { uid } from '../lib/id';
import { getRate } from '../fx/fx';
import { toEurMinor } from '../domain/money';
import type { DraftRow } from '../import/draft';
import { matchRule } from '../domain/rules';
import { defaultCategoryFor } from '../domain/defaults';

export async function saveTransaction(t: Transaction): Promise<void> {
  await db.transactions.put({ ...t, updatedAt: Date.now() });
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.delete(id);
}

export async function existingImportHashes(): Promise<Set<string>> {
  const keys = await db.transactions.orderBy('importHash').uniqueKeys();
  return new Set(keys.map(String));
}

export interface CommitResult {
  batchId: string;
  count: number;
  fxFallback: number;
}

/** Speichert die ausgewählten Import-Zeilen als Buchungen (inkl. EUR-Umrechnung). */
export async function commitImport(
  rows: DraftRow[],
  meta: { fileName: string; format: 'csv' | 'camt'; account: string }
): Promise<CommitResult> {
  const batchId = uid();
  const now = Date.now();
  const selected = rows.filter((r) => r.selected && !r.error);
  const txs: Transaction[] = [];
  let fxFallback = 0;
  for (const r of selected) {
    const fx = await getRate(r.currency, r.date);
    if (fx.source === 'fallback') fxFallback++;
    txs.push({
      id: uid(),
      kind: r.kind,
      date: r.date,
      merchant: r.merchant,
      description: r.description,
      categoryId: r.categoryId,
      amountMinor: r.amountMinor,
      currency: r.currency,
      fxRate: fx.rate,
      fxDate: fx.rateDate,
      fxSource: fx.source,
      eurMinor: toEurMinor(r.amountMinor, r.currency, fx.rate),
      paymentMethod: 'Konto',
      notes: '',
      tags: [],
      source: meta.format,
      account: meta.account,
      importHash: r.hash,
      importBatchId: batchId,
      createdAt: now,
      updatedAt: now
    });
  }
  const batch: ImportBatch = {
    id: batchId,
    fileName: meta.fileName,
    format: meta.format,
    account: meta.account,
    importedAt: now,
    count: txs.length
  };
  await db.transaction('rw', db.transactions, db.importBatches, async () => {
    await db.transactions.bulkAdd(txs);
    await db.importBatches.add(batch);
  });
  return { batchId, count: txs.length, fxFallback };
}

/** Macht einen Import rückgängig (löscht alle Buchungen dieses Imports). */
export async function undoImport(batchId: string): Promise<number> {
  return db.transaction('rw', db.transactions, db.importBatches, async () => {
    const n = await db.transactions.where('importBatchId').equals(batchId).delete();
    await db.importBatches.delete(batchId);
    return n;
  });
}

/** Wendet die Regeln auf Buchungen in den Standardkategorien („Sonstiges“) an. */
export async function applyRulesToUncategorized(): Promise<number> {
  const rules = await db.rules.toArray();
  const fallbacks = new Set([defaultCategoryFor('expense'), defaultCategoryFor('income')]);
  const txs = await db.transactions.filter((t) => fallbacks.has(t.categoryId)).toArray();
  let n = 0;
  const updates: Transaction[] = [];
  for (const t of txs) {
    const hit = matchRule(rules, t.kind as Kind, t.merchant, t.description);
    if (hit?.action === 'category' && hit.categoryId && hit.categoryId !== t.categoryId) {
      updates.push({ ...t, categoryId: hit.categoryId, updatedAt: Date.now() });
      n++;
    }
  }
  await db.transactions.bulkPut(updates);
  return n;
}

/** Kategorie löschen: Buchungen wandern in die Standardkategorie. */
export async function deleteCategory(id: string, kind: Kind): Promise<void> {
  const target = defaultCategoryFor(kind);
  if (id === target) throw new Error('Die Standardkategorie kann nicht gelöscht werden.');
  await db.transaction('rw', db.transactions, db.categories, db.rules, async () => {
    await db.transactions.where('categoryId').equals(id).modify({ categoryId: target });
    await db.rules.filter((r) => r.categoryId === id).delete();
    await db.categories.delete(id);
  });
}
