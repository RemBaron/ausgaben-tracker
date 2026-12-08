import type { Category, Kind, Rule, Transaction } from '../domain/types';
import { defaultCategoryFor } from '../domain/defaults';
import { suggestCategory, normalizeText } from '../domain/rules';
import { hash53 } from '../lib/id';

/** Einheitliche Rohbuchung aus CSV oder CAMT, vor Kategorisierung und Duplikatprüfung. */
export interface RawEntry {
  line: number;
  raw: string[];
  date: string;
  kind: Kind;
  amountMinor: number;
  currency: string;
  merchant: string;
  description: string;
  /** Kategorie-Spalte aus der Datei (falls vorhanden) */
  categoryHint: string;
  /** eindeutige Bankreferenz (CAMT) */
  ref?: string;
  error?: string;
}

export type DraftStatus = 'new' | 'duplicate' | 'similar' | 'ignored' | 'error';

export interface DraftRow extends RawEntry {
  key: number;
  selected: boolean;
  categoryId: string;
  status: DraftStatus;
  hash: string;
  /** Hinweis, z. B. welche Regel gegriffen hat */
  note?: string;
}

/** Basis für den Duplikat-Hash: Datum, Richtung, Betrag, Währung, normalisierter Text. */
export function baseKey(e: Pick<RawEntry, 'date' | 'kind' | 'amountMinor' | 'currency' | 'merchant' | 'description'>): string {
  const txt = normalizeText(`${e.merchant} ${e.description}`)
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 80);
  return `${e.date}|${e.kind}|${e.amountMinor}|${e.currency}|${txt}`;
}

/**
 * Hashes für eine Datei: identische Buchungen am selben Tag (z. B. 2× Bäcker 2,50 €) werden
 * durchnummeriert. Derselbe Auszug ergibt so beim erneuten Import exakt dieselben Hashes.
 */
export function assignHashes(entries: RawEntry[], account: string): string[] {
  const seen = new Map<string, number>();
  const acc = normalizeText(account);
  return entries.map((e) => {
    if (e.ref) return 'ref:' + hash53(`${acc}|${e.ref}|${e.amountMinor}`);
    const k = baseKey(e);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return 'h:' + hash53(`${acc}|${k}#${n}`);
  });
}

function findCategoryByName(categories: Category[], name: string, kind: Kind): string | undefined {
  const n = normalizeText(name);
  if (!n) return undefined;
  return categories.find((c) => c.kind === kind && !c.archived && normalizeText(c.name) === n)?.id;
}

export interface DraftContext {
  categories: Category[];
  rules: Rule[];
  history: Map<string, string>;
  /** bereits gespeicherte Import-Hashes */
  existingHashes: Set<string>;
  /** manuell erfasste Buchungen (für „ähnlich“-Hinweis) */
  manual: Transaction[];
  account: string;
}

export function buildDrafts(entries: RawEntry[], ctx: DraftContext): DraftRow[] {
  const hashes = assignHashes(entries, ctx.account);
  const manualIdx = new Map<string, Transaction>();
  for (const t of ctx.manual) manualIdx.set(`${t.date}|${t.kind}|${t.amountMinor}|${t.currency}`, t);

  return entries.map((e, i) => {
    const hash = hashes[i];
    const fallback = defaultCategoryFor(e.kind);
    if (e.error) {
      return { ...e, key: i, selected: false, categoryId: fallback, status: 'error', hash };
    }
    const hinted = e.categoryHint ? findCategoryByName(ctx.categories, e.categoryHint, e.kind) : undefined;
    const sug = suggestCategory(ctx.rules, ctx.history, e.kind, e.merchant, e.description, fallback);
    const categoryId = hinted ?? sug.categoryId;

    if (ctx.existingHashes.has(hash)) {
      return { ...e, key: i, selected: false, categoryId, status: 'duplicate', hash, note: 'Bereits importiert' };
    }
    if (sug.ignore) {
      return { ...e, key: i, selected: false, categoryId, status: 'ignored', hash, note: 'Durch Regel ignoriert' };
    }
    const similar = manualIdx.get(`${e.date}|${e.kind}|${e.amountMinor}|${e.currency}`);
    if (similar) {
      return {
        ...e,
        key: i,
        selected: false,
        categoryId,
        status: 'similar',
        hash,
        note: `Ähnlich zu manueller Buchung „${similar.merchant}“`
      };
    }
    return { ...e, key: i, selected: true, categoryId, status: 'new', hash };
  });
}

export function draftStats(rows: DraftRow[]) {
  const s = { total: rows.length, selected: 0, new: 0, duplicate: 0, similar: 0, ignored: 0, error: 0 };
  for (const r of rows) {
    s[r.status]++;
    if (r.selected) s.selected++;
  }
  return s;
}
