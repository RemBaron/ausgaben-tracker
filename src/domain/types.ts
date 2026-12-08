/** Ausgabe oder Einnahme. Beträge werden immer positiv gespeichert, `kind` gibt die Richtung an. */
export type Kind = 'expense' | 'income';

/** Herkunft einer Buchung. */
export type Source = 'manual' | 'csv' | 'camt';

/** Woher der Wechselkurs stammt. */
export type FxSource = 'identity' | 'ecb' | 'manual' | 'fallback';

export interface Transaction {
  id: string;
  kind: Kind;
  /** Buchungsdatum, ISO `YYYY-MM-DD` */
  date: string;
  /** Händler / Empfänger / Auftraggeber */
  merchant: string;
  /** Verwendungszweck / Beschreibung */
  description: string;
  categoryId: string;
  /** Originalbetrag in kleinster Einheit der Originalwährung (Cent), immer > 0 */
  amountMinor: number;
  /** ISO-4217-Code, z. B. EUR, USD */
  currency: string;
  /** 1 Einheit Originalwährung = fxRate EUR (bei EUR: 1) */
  fxRate: number;
  /** Datum des verwendeten Kurses */
  fxDate: string;
  fxSource: FxSource;
  /** Betrag in Euro-Cent, beim Speichern fixiert (historisch stabil) */
  eurMinor: number;
  paymentMethod: string;
  notes: string;
  tags: string[];
  source: Source;
  /** Konto / Bank, z. B. „BBVA“, „Trade Republic“ */
  account: string;
  /** Hash für die Duplikaterkennung beim Import */
  importHash?: string;
  importBatchId?: string;
  /** gehört zu einer wiederkehrenden Buchung (Serie) */
  recurringId?: string;
  createdAt: number;
  updatedAt: number;
}

export type Interval = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

/** Vorlage für eine wiederkehrende Buchung (Miete, Abo, Gehalt …). */
export interface Recurring {
  id: string;
  kind: Kind;
  merchant: string;
  description: string;
  categoryId: string;
  amountMinor: number;
  currency: string;
  paymentMethod: string;
  notes: string;
  tags: string[];
  interval: Interval;
  /** Tag im Monat (1–31) für monatlich/vierteljährlich/jährlich; bei kürzeren Monaten der letzte Tag */
  anchorDay: number;
  startDate: string;
  /** optionales Enddatum (inklusive) */
  endDate?: string;
  /** nächstes noch nicht gebuchtes Datum */
  nextDate: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Favorit/Vorlage für häufige Buchungen („Kaffee 3,50 € Bar“). */
export interface Template {
  id: string;
  /** Anzeigename, z. B. „Kaffee“ */
  name: string;
  kind: Kind;
  merchant: string;
  description: string;
  categoryId: string;
  /** 0 = Betrag beim Antippen abfragen */
  amountMinor: number;
  currency: string;
  paymentMethod: string;
  tags: string[];
  order: number;
  createdAt: number;
}

/** Eigene Händler-Zuordnung: automatischer Schlüssel einer Schreibweise → Anzeigename. */
export interface MerchantAlias {
  /** `rawKey()` der Schreibweise */
  key: string;
  name: string;
  updatedAt: number;
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  /** Emoji */
  icon: string;
  /** Hex-Farbe */
  color: string;
  /** Nicht in Summen/Statistik zählen (z. B. Umbuchungen, Sparplan, Bargeldabhebung) */
  excluded: boolean;
  archived: boolean;
  order: number;
  /** Monatsbudget in Euro-Cent (nur Ausgaben-Kategorien); leer = kein Budget */
  budgetMinor?: number;
}

export interface Rule {
  id: string;
  /** Suchbegriffe, mehrere mit `|` getrennt (Groß/Klein egal) */
  pattern: string;
  /** `category` = Kategorie setzen, `ignore` = beim Import überspringen */
  action: 'category' | 'ignore';
  categoryId?: string;
  /** Nur für Ausgaben oder Einnahmen; leer = beide */
  kind?: Kind;
  order: number;
}

export interface FxCacheEntry {
  /** `${currency}|${requestedDate}` */
  key: string;
  currency: string;
  date: string;
  /** tatsächliches Kursdatum (EZB veröffentlicht nur an Bankarbeitstagen) */
  rateDate: string;
  rate: number;
}

export interface FallbackRate {
  currency: string;
  rate: number;
  updatedAt: number;
  origin: 'auto' | 'manual';
}

export type DateFormat = 'auto' | 'DMY' | 'MDY' | 'YMD';

/** Spaltenindex je Feld, -1 = nicht zugeordnet */
export interface ColumnMapping {
  date: number;
  amount: number;
  debit: number;
  credit: number;
  merchant: number;
  description: number;
  currency: number;
  category: number;
}

export interface ImportProfile {
  id: string;
  name: string;
  /** normalisierte Kopfzeile – erkennt dasselbe Bankformat wieder */
  signature: string;
  mapping: ColumnMapping;
  delimiter: string;
  dateFormat: DateFormat;
  decimal: ',' | '.';
  invertSign: boolean;
  account: string;
  updatedAt: number;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  format: 'csv' | 'camt';
  account: string;
  importedAt: number;
  count: number;
}

export const PAYMENT_METHODS = ['Karte', 'Bar', 'Überweisung', 'Lastschrift', 'PayPal', 'Konto', 'Sonstiges'] as const;
