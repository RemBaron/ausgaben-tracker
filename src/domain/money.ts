/** Geldlogik: Beträge werden als Ganzzahl in der kleinsten Einheit (z. B. Cent) gespeichert. */

const decimalsCache = new Map<string, number>();

export function isCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

/** Nachkommastellen einer Währung (EUR 2, JPY 0, KWD 3). */
export function currencyDecimals(currency: string): number {
  const cached = decimalsCache.get(currency);
  if (cached !== undefined) return cached;
  let dec = 2;
  try {
    dec = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    dec = 2;
  }
  decimalsCache.set(currency, dec);
  return dec;
}

/** Rundet kaufmännisch und gleicht Gleitkomma-Fehler aus (10.005 * 100 = 1000.4999… → 1001). */
function roundHalfUp(x: number): number {
  return Math.round(Number(x.toFixed(6)));
}

export function toMinor(value: number, currency: string): number {
  return roundHalfUp(value * 10 ** currencyDecimals(currency));
}

export function fromMinor(minor: number, currency: string): number {
  return minor / 10 ** currencyDecimals(currency);
}

/** Rechnet einen Originalbetrag (Minor Units) mit Kurs „1 Einheit = rate EUR“ in Euro-Cent um. */
export function toEurMinor(amountMinor: number, currency: string, rate: number): number {
  if (currency === 'EUR') return amountMinor;
  return roundHalfUp(fromMinor(amountMinor, currency) * rate * 100);
}

const fmtCache = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, compact = false): Intl.NumberFormat {
  const key = currency + (compact ? ':c' : '');
  let f = fmtCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat('de-DE', {
        style: 'currency',
        currency,
        ...(compact ? { maximumFractionDigits: 0 } : {})
      });
    } catch {
      f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    fmtCache.set(key, f);
  }
  return f;
}

export function formatMoney(minor: number, currency: string, opts: { sign?: boolean; compact?: boolean } = {}): string {
  const s = formatter(currency, opts.compact).format(fromMinor(Math.abs(minor), currency));
  if (minor < 0) return `−${s}`;
  if (opts.sign && minor > 0) return `+${s}`;
  return s;
}

export function formatEur(minor: number, opts: { sign?: boolean; compact?: boolean } = {}): string {
  return formatMoney(minor, 'EUR', opts);
}

/**
 * Liest eine Benutzereingabe wie „12,50“, „12.50“, „1.234,56“ oder „1,234.56“.
 * Gibt die Zahl zurück oder null bei ungültiger Eingabe.
 */
export function parseUserAmount(input: string): number | null {
  let s = input.trim().replace(/\s|€|[A-Z]{3}/g, '');
  if (!s) return null;
  const lc = s.lastIndexOf(',');
  const ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {
    // das letzte Zeichen ist das Dezimaltrennzeichen
    if (lc > ld) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lc >= 0) {
    s = s.replace(',', '.');
    if ((s.match(/\./g) ?? []).length > 1) return null;
  } else if (ld >= 0 && (s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, ''); // 1.234.567 = Tausenderpunkte
  }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Zahl für Eingabefelder im deutschen Format (ohne Tausenderpunkte). */
export function toInputString(minor: number, currency: string): string {
  const dec = currencyDecimals(currency);
  return fromMinor(minor, currency).toFixed(dec).replace('.', ',');
}

export function formatRate(rate: number): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6, minimumFractionDigits: 4 }).format(rate);
}
