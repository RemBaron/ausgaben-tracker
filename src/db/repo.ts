/** Schreibzugriffe auf die Datenbank. */
import { db } from './db';
import type { ImportBatch, Interval, Kind, Recurring, Template, Transaction } from '../domain/types';
import { aliasKey, prettify, type MerchantGroup } from '../domain/merchants';
import { dueDates, nextOccurrence } from '../domain/recurring';
import { todayISO } from '../lib/dates';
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

// ---------- Wiederkehrende Buchungen ----------

let materializing: Promise<number> | null = null;

/**
 * Legt alle fälligen Buchungen aller aktiven Serien bis heute an (holt verpasste Termine nach).
 * IDs sind deterministisch (`rec-<serie>-<datum>`), dadurch entstehen auch bei parallelen Aufrufen keine Doppelten.
 */
export function materializeRecurring(today = todayISO()): Promise<number> {
  if (!materializing) {
    materializing = doMaterialize(today).finally(() => {
      materializing = null;
    });
  }
  return materializing;
}

async function doMaterialize(today: string): Promise<number> {
  const due = await db.recurring.where('nextDate').belowOrEqual(today).toArray();
  let created = 0;
  for (const rec of due) {
    const { dates, next } = dueDates(rec, today);
    if (!rec.active) continue;
    const txs: Transaction[] = [];
    for (const date of dates) {
      const fx = await getRate(rec.currency, date).catch(() => null);
      if (!fx) break; // ohne Kurs nicht buchen – nächster Versuch beim nächsten Start
      const now = Date.now();
      txs.push({
        id: `rec-${rec.id}-${date}`,
        kind: rec.kind,
        date,
        merchant: rec.merchant,
        description: rec.description,
        categoryId: rec.categoryId,
        amountMinor: rec.amountMinor,
        currency: rec.currency,
        fxRate: fx.rate,
        fxDate: fx.rateDate,
        fxSource: fx.source,
        eurMinor: toEurMinor(rec.amountMinor, rec.currency, fx.rate),
        paymentMethod: rec.paymentMethod,
        notes: rec.notes,
        tags: rec.tags,
        source: 'manual',
        account: '',
        recurringId: rec.id,
        createdAt: now,
        updatedAt: now
      });
    }
    const newNext = txs.length === dates.length ? next : txs.length ? nextOccurrence(txs[txs.length - 1].date, rec.interval, rec.anchorDay) : rec.nextDate;
    await db.transaction('rw', db.transactions, db.recurring, async () => {
      for (const t of txs) {
        // vorhandene (z. B. bereits bearbeitete) Buchung nie überschreiben
        if (!(await db.transactions.get(t.id))) {
          await db.transactions.add(t);
          created++;
        }
      }
      await db.recurring.update(rec.id, { nextDate: newNext, updatedAt: Date.now() });
    });
  }
  return created;
}

/** Neue Serie aus einer gerade gespeicherten Buchung: die Buchung ist der erste Termin. */
export async function createRecurringFrom(t: Transaction, interval: Interval, endDate?: string): Promise<Recurring> {
  const anchorDay = Number(t.date.slice(8, 10));
  const rec: Recurring = {
    id: uid(),
    kind: t.kind,
    merchant: t.merchant,
    description: t.description,
    categoryId: t.categoryId,
    amountMinor: t.amountMinor,
    currency: t.currency,
    paymentMethod: t.paymentMethod,
    notes: t.notes,
    tags: t.tags,
    interval,
    anchorDay,
    startDate: t.date,
    endDate: endDate || undefined,
    nextDate: nextOccurrence(t.date, interval, anchorDay),
    active: true,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.transactions, db.recurring, async () => {
    await db.recurring.add(rec);
    await db.transactions.put({ ...t, recurringId: rec.id, updatedAt: Date.now() });
  });
  return rec;
}

/** Serie löschen; bereits gebuchte Termine bleiben als normale Buchungen erhalten. */
export async function deleteRecurring(id: string): Promise<void> {
  await db.transaction('rw', db.transactions, db.recurring, async () => {
    await db.transactions.where('recurringId').equals(id).modify((t) => {
      delete t.recurringId;
    });
    await db.recurring.delete(id);
  });
}

/** Kategorie löschen: Buchungen wandern in die Standardkategorie. */
export async function deleteCategory(id: string, kind: Kind): Promise<void> {
  const target = defaultCategoryFor(kind);
  if (id === target) throw new Error('Die Standardkategorie kann nicht gelöscht werden.');
  await db.transaction('rw', [db.transactions, db.categories, db.rules, db.recurring, db.templates], async () => {
    await db.transactions.where('categoryId').equals(id).modify({ categoryId: target });
    await db.recurring.filter((r) => r.categoryId === id).modify({ categoryId: target });
    await db.templates.filter((r) => r.categoryId === id).modify({ categoryId: target });
    await db.rules.filter((r) => r.categoryId === id).delete();
    await db.categories.delete(id);
  });
}

// ---------- Favoriten ----------

/** Favorit aus einer Buchung anlegen. */
export async function createTemplateFrom(t: Transaction, name: string, withAmount = true): Promise<Template> {
  const last = await db.templates.orderBy('order').last();
  const tpl: Template = {
    id: uid(),
    name: name.trim() || t.merchant || 'Favorit',
    kind: t.kind,
    merchant: t.merchant,
    description: t.description,
    categoryId: t.categoryId,
    amountMinor: withAmount ? t.amountMinor : 0,
    currency: t.currency,
    paymentMethod: t.paymentMethod,
    tags: t.tags,
    order: (last?.order ?? 0) + 1,
    createdAt: Date.now()
  };
  await db.templates.add(tpl);
  return tpl;
}

/** Favorit sofort mit heutigem Datum buchen. Wirft einen Fehler, wenn kein Kurs verfügbar ist. */
export async function bookTemplate(tpl: Template, date = todayISO()): Promise<Transaction> {
  if (tpl.amountMinor <= 0) throw new Error('Dieser Favorit hat keinen festen Betrag.');
  const fx = await getRate(tpl.currency, date);
  const now = Date.now();
  const t: Transaction = {
    id: uid(),
    kind: tpl.kind,
    date,
    merchant: tpl.merchant,
    description: tpl.description,
    categoryId: tpl.categoryId,
    amountMinor: tpl.amountMinor,
    currency: tpl.currency,
    fxRate: fx.rate,
    fxDate: fx.rateDate,
    fxSource: fx.source,
    eurMinor: toEurMinor(tpl.amountMinor, tpl.currency, fx.rate),
    paymentMethod: tpl.paymentMethod,
    notes: '',
    tags: tpl.tags,
    source: 'manual',
    account: '',
    createdAt: now,
    updatedAt: now
  };
  await db.transactions.add(t);
  return t;
}

// ---------- Händler zusammenfassen ----------
// Es werden nur Zuordnungen gespeichert; die Buchungen selbst bleiben unverändert.

/** Mehrere Händlergruppen unter einem Namen zusammenführen (auch: Gruppe umbenennen). */
export async function mergeMerchantGroups(groups: MerchantGroup[], name: string): Promise<void> {
  const n = name.trim();
  if (!n) return;
  const now = Date.now();
  const keys = [...new Set(groups.flatMap((g) => g.keys))];
  await db.merchantAliases.bulkPut(keys.map((key) => ({ key, name: n, updatedAt: now })));
}

/** Eigene Zuordnungen einer Gruppe entfernen (zurück zur automatischen Erkennung). */
export async function resetMerchantGroup(g: MerchantGroup): Promise<void> {
  await db.merchantAliases.bulkDelete(g.keys);
}

/** Eine Schreibweise aus ihrer Gruppe lösen: sie bekommt einen eigenen Namen. */
export async function detachMerchantVariant(raw: string, name = prettify(raw)): Promise<void> {
  await db.merchantAliases.put({ key: aliasKey(raw), name, updatedAt: Date.now() });
}
