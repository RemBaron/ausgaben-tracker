import { describe, expect, it } from 'vitest';
import { csvToEntries, detectFormats, detectHeaderRow, guessMapping, parseCsvText } from '../src/import/csv';
import { assignHashes, buildDrafts, type RawEntry } from '../src/import/draft';
import { defaultCategories, defaultRules } from '../src/domain/defaults';
import { matchRule } from '../src/domain/rules';

const SPARKASSE_LIKE = `Kontonummer;DE12 3456 7890 1234 5678 90
Zeitraum;01.11.2026 - 30.11.2026

Buchungstag;Valutadatum;Buchungstext;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Betrag;Waehrung
03.11.2026;03.11.2026;Kartenzahlung;REWE Markt Berlin;REWE;-54,20;EUR
05.11.2026;05.11.2026;Gehalt;Gehalt November;Arbeitgeber GmbH;3.200,00;EUR
05.11.2026;05.11.2026;Kartenzahlung;Baeckerei;Baeckerei Mueller;-2,50;EUR
05.11.2026;05.11.2026;Kartenzahlung;Baeckerei;Baeckerei Mueller;-2,50;EUR
10.11.2026;10.11.2026;Lastschrift;Ueberweisung Miete;Hausverwaltung;-950,00;EUR
`;

const BBVA_LIKE = `Fecha,Concepto,Movimiento,Importe,Divisa,Observaciones
02/11/2026,MERCADONA VALENCIA,Pago con tarjeta,-32.10,EUR,
15/11/2026,NOMINA EMPRESA SL,Transferencia recibida,"2,100.00",EUR,
`;

describe('CSV-Import', () => {
  it('findet die Kopfzeile hinter Kontoinfos', () => {
    const p = parseCsvText(SPARKASSE_LIKE);
    expect(p.delimiter).toBe(';');
    expect(p.rows[p.headerRow][0]).toBe('Buchungstag');
    expect(detectHeaderRow(p.rows)).toBe(p.headerRow);
  });

  it('ordnet deutsche Spalten zu und liest Buchungen', () => {
    const p = parseCsvText(SPARKASSE_LIKE);
    const m = guessMapping(p.rows[p.headerRow]);
    expect(m.date).toBe(0);
    expect(m.amount).toBe(5);
    expect(m.currency).toBe(6);
    expect(m.merchant).toBe(4);
    expect(m.description).toBe(3);
    const fmt = detectFormats(p.rows, p.headerRow, m);
    expect(fmt.decimal).toBe(',');
    const e = csvToEntries(p.rows, { headerRow: p.headerRow, mapping: m, ...fmt, invertSign: false, defaultCurrency: 'EUR' });
    expect(e).toHaveLength(5);
    expect(e[0]).toMatchObject({ date: '2026-11-03', kind: 'expense', amountMinor: 5420, merchant: 'REWE' });
    expect(e[1]).toMatchObject({ kind: 'income', amountMinor: 320000 });
  });

  it('versteht spanische Exporte (BBVA)', () => {
    const p = parseCsvText(BBVA_LIKE);
    const m = guessMapping(p.rows[p.headerRow]);
    expect(m.date).toBe(0);
    expect(m.amount).toBe(3);
    const fmt = detectFormats(p.rows, p.headerRow, m);
    expect(fmt.decimal).toBe('.');
    const e = csvToEntries(p.rows, { headerRow: p.headerRow, mapping: m, ...fmt, invertSign: false, defaultCurrency: 'EUR' });
    expect(e[0]).toMatchObject({ date: '2026-11-02', kind: 'expense', amountMinor: 3210 });
    expect(e[1]).toMatchObject({ date: '2026-11-15', kind: 'income', amountMinor: 210000 });
  });
});

describe('Duplikaterkennung', () => {
  const entries = (): RawEntry[] => {
    const p = parseCsvText(SPARKASSE_LIKE);
    const m = guessMapping(p.rows[p.headerRow]);
    return csvToEntries(p.rows, { headerRow: p.headerRow, mapping: m, dateFormat: 'DMY', decimal: ',', invertSign: false, defaultCurrency: 'EUR' });
  };

  it('gleiche Buchungen am selben Tag bekommen unterschiedliche Hashes', () => {
    const h = assignHashes(entries(), 'Sparkasse');
    expect(new Set(h).size).toBe(h.length);
  });

  it('erneuter Import derselben Datei = alles Duplikate', () => {
    const first = assignHashes(entries(), 'Sparkasse');
    const drafts = buildDrafts(entries(), {
      categories: defaultCategories(),
      rules: defaultRules(),
      history: new Map(),
      existingHashes: new Set(first),
      manual: [],
      account: 'Sparkasse'
    });
    expect(drafts.every((d) => d.status === 'duplicate' && !d.selected)).toBe(true);
  });

  it('kategorisiert über Regeln', () => {
    const drafts = buildDrafts(entries(), {
      categories: defaultCategories(),
      rules: defaultRules(),
      history: new Map(),
      existingHashes: new Set(),
      manual: [],
      account: 'Sparkasse'
    });
    expect(drafts[0].categoryId).toBe('lebensmittel');
    expect(drafts[1].categoryId).toBe('gehalt');
    expect(drafts[4].categoryId).toBe('wohnen');
  });
});

describe('Regeln', () => {
  it('„ uber“ trifft nicht „Überweisung“', () => {
    expect(matchRule(defaultRules(), 'expense', 'Überweisung', 'Miete Dezember')?.categoryId).toBe('wohnen');
    expect(matchRule(defaultRules(), 'expense', 'UBER *TRIP', '')?.categoryId).toBe('mobilitaet');
  });
});
