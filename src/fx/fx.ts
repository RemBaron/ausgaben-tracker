/**
 * Wechselkurse in EUR.
 * Quelle: EZB-Referenzkurse über die Frankfurter-API (kein API-Key, es werden nur Währung + Datum übertragen).
 * Reihenfolge: Cache → Live-Abruf → hinterlegter Fallback-Kurs (auto/manuell) → Fehler.
 */
import { db } from '../db/db';
import { todayISO } from '../lib/dates';
import type { FallbackRate, FxSource } from '../domain/types';

export interface RateResult {
  /** 1 Einheit Währung = rate EUR */
  rate: number;
  rateDate: string;
  source: FxSource;
}

const ENDPOINTS = ['https://api.frankfurter.dev/v1', 'https://api.frankfurter.app'];
const TIMEOUT_MS = 6000;

export class NoRateError extends Error {
  constructor(currency: string) {
    super(`Kein Wechselkurs für ${currency} verfügbar – bitte manuell eintragen.`);
  }
}

async function fetchJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

interface FrankfurterResponse {
  date: string;
  rates: Record<string, number>;
}

/** Holt „1 currency = x EUR“ für ein Datum (oder den neuesten Kurs). */
async function fetchRate(currency: string, date: string): Promise<{ rate: number; rateDate: string }> {
  const when = date >= todayISO() ? 'latest' : date;
  let lastErr: unknown;
  for (const base of ENDPOINTS) {
    try {
      const data = (await fetchJson(`${base}/${when}?base=${currency}&symbols=EUR`)) as FrankfurterResponse;
      const rate = data?.rates?.EUR;
      if (typeof rate === 'number' && rate > 0) return { rate, rateDate: data.date };
      throw new Error('Unbekannte Währung');
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Kursabruf fehlgeschlagen');
}

async function updateAutoFallback(currency: string, rate: number): Promise<void> {
  const existing = await db.fallbackRates.get(currency);
  if (existing?.origin === 'manual') return; // manuell gepflegte Kurse nie überschreiben
  await db.fallbackRates.put({ currency, rate, updatedAt: Date.now(), origin: 'auto' });
}

export async function getRate(currency: string, date: string): Promise<RateResult> {
  if (currency === 'EUR') return { rate: 1, rateDate: date, source: 'identity' };

  const key = `${currency}|${date}`;
  const cached = await db.fxCache.get(key);
  // „latest“-Kurse von heute nur am selben Tag wiederverwenden
  if (cached) return { rate: cached.rate, rateDate: cached.rateDate, source: 'ecb' };

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const { rate, rateDate } = await fetchRate(currency, date);
      await db.fxCache.put({ key, currency, date, rateDate, rate });
      await updateAutoFallback(currency, rate);
      return { rate, rateDate, source: 'ecb' };
    } catch {
      /* weiter zum Fallback */
    }
  }

  const fb = await db.fallbackRates.get(currency);
  if (fb) return { rate: fb.rate, rateDate: new Date(fb.updatedAt).toISOString().slice(0, 10), source: 'fallback' };

  // letzter bekannter EZB-Kurs dieser Währung
  const last = await db.fxCache.where('currency').equals(currency).reverse().sortBy('date');
  if (last.length) return { rate: last[0].rate, rateDate: last[0].rateDate, source: 'fallback' };

  throw new NoRateError(currency);
}

/** Aktualisiert die Fallback-Kurse für alle gängigen bzw. bereits genutzten Währungen (max. 1×/Tag). */
export async function refreshFallbackRates(currencies: string[], force = false): Promise<number> {
  const meta = await db.meta.get('fxRefreshedAt');
  const last = typeof meta?.value === 'number' ? meta.value : 0;
  if (!force && Date.now() - last < 24 * 3600 * 1000) return 0;
  const list = [...new Set(currencies.filter((c) => c !== 'EUR'))];
  if (!list.length) return 0;
  let data: FrankfurterResponse | null = null;
  for (const base of ENDPOINTS) {
    try {
      data = (await fetchJson(`${base}/latest?base=EUR&symbols=${list.join(',')}`)) as FrankfurterResponse;
      break;
    } catch {
      /* nächster Endpunkt */
    }
  }
  if (!data?.rates) return 0;
  let n = 0;
  for (const [cur, perEur] of Object.entries(data.rates)) {
    if (perEur > 0) {
      await updateAutoFallback(cur, 1 / perEur);
      n++;
    }
  }
  await db.meta.put({ key: 'fxRefreshedAt', value: Date.now() });
  return n;
}

export async function setManualFallback(currency: string, rate: number): Promise<void> {
  const entry: FallbackRate = { currency, rate, updatedAt: Date.now(), origin: 'manual' };
  await db.fallbackRates.put(entry);
}

export function fxSourceLabel(s: FxSource): string {
  switch (s) {
    case 'identity':
      return 'EUR';
    case 'ecb':
      return 'EZB-Kurs';
    case 'manual':
      return 'manuell';
    case 'fallback':
      return 'hinterlegter Kurs';
  }
}
