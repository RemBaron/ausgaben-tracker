import Papa from 'papaparse';
import type { ColumnMapping, DateFormat } from '../domain/types';
import { detectDateFormat, detectDecimal, parseAmount, parseDate } from './parse';
import { toMinor, isCurrencyCode } from '../domain/money';
import type { RawEntry } from './draft';

export interface ParsedCsv {
  rows: string[][];
  delimiter: string;
  headerRow: number;
}

export const DELIMITERS: { value: string; label: string }[] = [
  { value: '', label: 'Automatisch' },
  { value: ';', label: 'Semikolon ;' },
  { value: ',', label: 'Komma ,' },
  { value: '\t', label: 'Tabulator' },
  { value: '|', label: 'Senkrechter Strich |' }
];

export function parseCsvText(text: string, delimiter = ''): ParsedCsv {
  const res = Papa.parse<string[]>(text, {
    delimiter,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [';', ',', '\t', '|']
  });
  const rows = res.data.map((r) => r.map((c) => (c ?? '').toString().trim()));
  return { rows, delimiter: res.meta.delimiter, headerRow: detectHeaderRow(rows) };
}

/**
 * Viele Banken stellen Kontoinfos vor die eigentliche Tabelle.
 * Kopfzeile = erste Zeile mit der häufigsten Spaltenzahl, die überwiegend Text (keine Zahlen/Daten) enthält.
 */
export function detectHeaderRow(rows: string[][]): number {
  const counts = new Map<number, number>();
  for (const r of rows) {
    if (r.filter((c) => c !== '').length >= 2) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
  }
  let modeLen = 0;
  let best = -1;
  for (const [len, n] of counts) {
    if (n > best || (n === best && len > modeLen)) {
      best = n;
      modeLen = len;
    }
  }
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const r = rows[i];
    if (r.length !== modeLen) continue;
    const filled = r.filter((c) => c !== '');
    if (filled.length < 2) continue;
    const textual = filled.filter((c) => !parseDate(c) && parseAmount(c, ',') === null).length;
    if (textual >= Math.ceil(filled.length * 0.6)) return i;
  }
  return 0;
}

export function headerSignature(header: string[]): string {
  return header.map((h) => normHeader(h)).join('|');
}

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Schlüsselwörter je Feld (DE / EN / ES), wichtigste zuerst. */
const KEYWORDS: Record<keyof ColumnMapping, string[]> = {
  date: ['buchungstag', 'buchungsdatum', 'datum', 'date', 'booking date', 'fecha', 'fecha operacion', 'valutadatum', 'wertstellung', 'valuta', 'f valor'],
  amount: ['betrag', 'betrag eur', 'betrag euro', 'amount', 'importe', 'umsatz', 'value', 'summe', 'cantidad'],
  debit: ['soll', 'ausgang', 'belastung', 'lastschrift', 'debit', 'cargo', 'ausgaben', 'withdrawal'],
  credit: ['haben', 'eingang', 'gutschrift', 'credit', 'abono', 'einnahmen', 'deposit'],
  merchant: [
    'zahlungsempfanger', 'empfanger', 'beguenstigter', 'begunstigter', 'auftraggeber', 'auftraggeber begunstigter',
    'name', 'payee', 'counterparty', 'counterparty name', 'partner', 'merchant', 'concepto', 'beschreibung', 'description'
  ],
  description: ['verwendungszweck', 'buchungstext', 'purpose', 'reference', 'details', 'movimiento', 'observaciones', 'info', 'notiz', 'memo', 'description', 'beschreibung', 'typ', 'type'],
  currency: ['wahrung', 'waehrung', 'currency', 'divisa', 'moneda'],
  category: ['kategorie', 'category', 'categoria']
};

export function emptyMapping(): ColumnMapping {
  return { date: -1, amount: -1, debit: -1, credit: -1, merchant: -1, description: -1, currency: -1, category: -1 };
}

/** Errät die Spaltenzuordnung anhand der Kopfzeile. */
export function guessMapping(header: string[]): ColumnMapping {
  const norm = header.map(normHeader);
  const taken = new Set<number>();
  const mapping = emptyMapping();
  const order: (keyof ColumnMapping)[] = ['date', 'amount', 'currency', 'category', 'merchant', 'description', 'debit', 'credit'];
  for (const field of order) {
    let bestIdx = -1;
    let bestScore = 0;
    KEYWORDS[field].forEach((kw, rank) => {
      norm.forEach((h, i) => {
        if (taken.has(i) || !h) return;
        let score = 0;
        if (h === kw) score = 100;
        else if (h.startsWith(kw + ' ') || h.endsWith(' ' + kw)) score = 70;
        else if (kw.length >= 4 && h.includes(kw)) score = 40;
        score -= rank; // frühere Schlüsselwörter bevorzugen
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      });
    });
    if (bestIdx >= 0) {
      mapping[field] = bestIdx;
      taken.add(bestIdx);
    }
  }
  // Wenn es eine Betragsspalte gibt, keine Soll/Haben-Spalten verwenden
  if (mapping.amount >= 0) {
    mapping.debit = -1;
    mapping.credit = -1;
  }
  return mapping;
}

export interface CsvOptions {
  headerRow: number;
  mapping: ColumnMapping;
  dateFormat: DateFormat;
  decimal: ',' | '.';
  invertSign: boolean;
  defaultCurrency: string;
}

/** Erkennt Datums- und Dezimalformat aus den Datenzeilen. */
export function detectFormats(rows: string[][], headerRow: number, mapping: ColumnMapping): { dateFormat: DateFormat; decimal: ',' | '.' } {
  const data = rows.slice(headerRow + 1, headerRow + 201);
  const col = (i: number) => (i >= 0 ? data.map((r) => r[i] ?? '') : []);
  const amountSamples = [...col(mapping.amount), ...col(mapping.debit), ...col(mapping.credit)];
  return { dateFormat: detectDateFormat(col(mapping.date)), decimal: detectDecimal(amountSamples) };
}

/** Datenzeilen → einheitliche Rohbuchungen (oder Fehler je Zeile). */
export function csvToEntries(rows: string[][], o: CsvOptions): RawEntry[] {
  const out: RawEntry[] = [];
  const m = o.mapping;
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  rows.slice(o.headerRow + 1).forEach((r, i) => {
    const line = o.headerRow + 2 + i;
    if (r.every((c) => !c)) return;
    const date = parseDate(get(r, m.date), o.dateFormat);
    let value: number | null = null;
    if (m.amount >= 0) {
      value = parseAmount(get(r, m.amount), o.decimal);
    } else {
      const d = parseAmount(get(r, m.debit), o.decimal);
      const c = parseAmount(get(r, m.credit), o.decimal);
      if (d) value = -Math.abs(d);
      else if (c) value = Math.abs(c);
      else if (d === 0 || c === 0) value = 0;
    }
    if (value !== null && o.invertSign) value = -value;
    const curRaw = get(r, m.currency).toUpperCase();
    const currency = isCurrencyCode(curRaw) ? curRaw : o.defaultCurrency;
    let merchant = get(r, m.merchant);
    const description = get(r, m.description);
    if (!merchant) merchant = description.slice(0, 60);
    const base = { line, raw: r, merchant, description: description === merchant ? '' : description, currency, categoryHint: get(r, m.category) };
    if (!date) {
      out.push({ ...base, date: '', kind: 'expense', amountMinor: 0, error: `Datum nicht erkannt: „${get(r, m.date)}“` });
      return;
    }
    if (value === null) {
      out.push({ ...base, date, kind: 'expense', amountMinor: 0, error: 'Betrag nicht erkannt' });
      return;
    }
    if (value === 0) {
      out.push({ ...base, date, kind: 'expense', amountMinor: 0, error: 'Betrag ist 0' });
      return;
    }
    out.push({ ...base, date, kind: value < 0 ? 'expense' : 'income', amountMinor: toMinor(Math.abs(value), currency) });
  });
  return out;
}
