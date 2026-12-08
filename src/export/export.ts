/** Export als CSV (UTF-8 mit BOM) / JSON sowie vollständiges Backup. */
import type { Category, Transaction } from '../domain/types';
import { currencyDecimals, fromMinor } from '../domain/money';
import { db } from '../db/db';
import { todayISO } from '../lib/dates';

export type CsvDialect = 'standard' | 'excel-de';

export const CSV_COLUMNS = [
  'id',
  'date',
  'type',
  'merchant',
  'description',
  'category',
  'original_amount',
  'original_currency',
  'fx_rate_to_eur',
  'fx_date',
  'fx_source',
  'eur_amount',
  'payment_method',
  'source',
  'account',
  'tags',
  'notes',
  'merchant_group'
] as const;

/** Liefert den zusammengefassten Händlernamen (siehe domain/merchants.ts). */
export type MerchantNamer = (raw: string) => string;

function cell(v: string, delim: string): string {
  if (v.includes(delim) || v.includes('"') || v.includes('\n') || v.includes('\r')) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

/**
 * CSV-Datei:
 * - `standard`: Komma als Trennzeichen, Punkt als Dezimalzeichen (Python/pandas, Numbers, LibreOffice)
 * - `excel-de`: Semikolon + Dezimalkomma (öffnet sich in deutschem Excel per Doppelklick korrekt)
 * Beträge sind immer positiv; `type` = expense | income.
 */
export function toCsv(txs: Transaction[], categories: Category[], dialect: CsvDialect = 'standard', merchantName: MerchantNamer = (m) => m): string {
  const delim = dialect === 'excel-de' ? ';' : ',';
  const num = (n: number, digits: number) => {
    const s = n.toFixed(digits);
    return dialect === 'excel-de' ? s.replace('.', ',') : s;
  };
  const cats = new Map(categories.map((c) => [c.id, c.name]));
  const lines = [CSV_COLUMNS.join(delim)];
  for (const t of txs) {
    const row = [
      t.id,
      t.date,
      t.kind,
      t.merchant,
      t.description,
      cats.get(t.categoryId) ?? t.categoryId,
      num(fromMinor(t.amountMinor, t.currency), currencyDecimals(t.currency)),
      t.currency,
      num(t.fxRate, 6),
      t.fxDate,
      t.fxSource,
      num(t.eurMinor / 100, 2),
      t.paymentMethod,
      t.source,
      t.account,
      t.tags.join(' '),
      t.notes,
      merchantName(t.merchant)
    ];
    lines.push(row.map((v) => cell(String(v ?? ''), delim)).join(delim));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function toJson(txs: Transaction[], categories: Category[], merchantName: MerchantNamer = (m) => m): string {
  const cats = new Map(categories.map((c) => [c.id, c.name]));
  return JSON.stringify(
    txs.map((t) => ({
      id: t.id,
      date: t.date,
      type: t.kind,
      merchant: t.merchant,
      description: t.description,
      category: cats.get(t.categoryId) ?? t.categoryId,
      original_amount: fromMinor(t.amountMinor, t.currency),
      original_currency: t.currency,
      fx_rate_to_eur: t.fxRate,
      fx_date: t.fxDate,
      fx_source: t.fxSource,
      eur_amount: t.eurMinor / 100,
      payment_method: t.paymentMethod,
      source: t.source,
      account: t.account,
      tags: t.tags,
      notes: t.notes,
      merchant_group: merchantName(t.merchant)
    })),
    null,
    2
  );
}

/**
 * Teilt die Datei über das native Teilen-Menü (Android: Mail, Drive, Nearby Share …);
 * fällt auf einen normalen Download zurück.
 */
export async function shareOrDownload(content: string, filename: string, mime: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([content], { type: mime });
  const file = new File([blob], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // sonst Download versuchen
    }
  }
  download(blob, filename);
  return 'downloaded';
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function exportFileName(prefix: string, ext: string): string {
  return `${prefix}_${todayISO()}.${ext}`;
}

// ---------- Backup ----------

export interface Backup {
  app: 'ausgaben-tracker';
  version: 1;
  exportedAt: string;
  transactions: Transaction[];
  categories: Category[];
  rules: unknown[];
  fallbackRates: unknown[];
  importProfiles: unknown[];
  importBatches: unknown[];
  recurring?: unknown[];
  templates?: unknown[];
  merchantAliases?: unknown[];
}

export async function createBackup(): Promise<string> {
  const backup: Backup = {
    app: 'ausgaben-tracker',
    version: 1,
    exportedAt: new Date().toISOString(),
    transactions: await db.transactions.toArray(),
    categories: await db.categories.toArray(),
    rules: await db.rules.toArray(),
    fallbackRates: await db.fallbackRates.toArray(),
    importProfiles: await db.importProfiles.toArray(),
    importBatches: await db.importBatches.toArray(),
    recurring: await db.recurring.toArray(),
    templates: await db.templates.toArray(),
    merchantAliases: await db.merchantAliases.toArray()
  };
  return JSON.stringify(backup);
}

/** Stellt ein Backup wieder her. Ersetzt ALLE vorhandenen Daten. */
export async function restoreBackup(json: string): Promise<number> {
  const data = JSON.parse(json) as Partial<Backup>;
  if (data.app !== 'ausgaben-tracker' || !Array.isArray(data.transactions) || !Array.isArray(data.categories)) {
    throw new Error('Das ist keine gültige Backup-Datei dieser App.');
  }
  await db.transaction(
    'rw',
    [db.transactions, db.categories, db.rules, db.fallbackRates, db.importProfiles, db.importBatches, db.recurring, db.templates, db.merchantAliases],
    async () => {
      await Promise.all([
        db.recurring.clear(),
        db.templates.clear(),
        db.merchantAliases.clear(),
        db.transactions.clear(),
        db.categories.clear(),
        db.rules.clear(),
        db.fallbackRates.clear(),
        db.importProfiles.clear(),
        db.importBatches.clear()
      ]);
      await db.transactions.bulkAdd(data.transactions!);
      await db.categories.bulkAdd(data.categories!);
      await db.rules.bulkAdd((data.rules ?? []) as never[]);
      await db.fallbackRates.bulkAdd((data.fallbackRates ?? []) as never[]);
      await db.importProfiles.bulkAdd((data.importProfiles ?? []) as never[]);
      await db.importBatches.bulkAdd((data.importBatches ?? []) as never[]);
      await db.recurring.bulkAdd((data.recurring ?? []) as never[]);
      await db.templates.bulkAdd((data.templates ?? []) as never[]);
      await db.merchantAliases.bulkAdd((data.merchantAliases ?? []) as never[]);
    }
  );
  return data.transactions.length;
}

// ---------- Backup erstellen + Erinnerung ----------

export const BACKUP_REMIND_DAYS = 30;

/**
 * Erstellt ein Backup und übergibt es an das Teilen-Menü (Android: Google Drive, Mail …)
 * oder lädt es herunter. Merkt sich den Zeitpunkt für die Backup-Erinnerung.
 */
export async function runBackup(mode: 'share' | 'download' = 'share'): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const json = await createBackup();
  const name = exportFileName('ausgaben-backup', 'json');
  let res: 'shared' | 'downloaded' | 'cancelled';
  if (mode === 'download') {
    download(new Blob([json], { type: 'application/json' }), name);
    res = 'downloaded';
  } else {
    res = await shareOrDownload(json, name, 'application/json');
  }
  if (res !== 'cancelled') await db.meta.put({ key: 'lastBackupAt', value: Date.now() });
  return res;
}

/** Soll die Übersicht an ein Backup erinnern? Gibt die Tage seit dem letzten Backup zurück (null = noch nie). */
export function backupReminder(
  lastBackupAt: number | undefined,
  snoozeUntil: number | undefined,
  txCount: number,
  now = Date.now()
): { show: boolean; days: number | null } {
  const days = lastBackupAt ? Math.floor((now - lastBackupAt) / 86_400_000) : null;
  if (txCount === 0) return { show: false, days };
  if (snoozeUntil && snoozeUntil > now) return { show: false, days };
  return { show: days === null ? txCount >= 5 : days >= BACKUP_REMIND_DAYS, days };
}
