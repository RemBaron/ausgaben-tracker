import type { DateFormat } from '../domain/types';
import { ymd } from '../lib/dates';

/** Datei-Bytes in Text: UTF-8 (mit/ohne BOM), sonst Windows-1252 (ältere deutsche Bank-Exporte). */
export function decodeBytes(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Erkennt das Dezimaltrennzeichen einer Betragsspalte anhand von Beispielwerten. */
export function detectDecimal(samples: string[]): ',' | '.' {
  let comma = 0;
  let dot = 0;
  for (const raw of samples) {
    const s = raw.replace(/[^\d.,]/g, '');
    if (!s) continue;
    const lc = s.lastIndexOf(',');
    const ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) {
      if (lc > ld) comma++;
      else dot++;
      continue;
    }
    const idx = Math.max(lc, ld);
    if (idx < 0) continue;
    const after = s.length - idx - 1;
    if (after === 3) continue; // „1.234“ / „1,234“ ist mehrdeutig
    if (lc >= 0) comma++;
    else dot++;
  }
  return dot > comma ? '.' : ',';
}

/**
 * Liest Bankbeträge: „-1.234,56“, „1,234.56“, „−12,00 €“, „12,00-“, „(12.00)“, „+5,00 EUR“.
 */
export function parseAmount(raw: string, decimal: ',' | '.'): number | null {
  let s = (raw ?? '').trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[−‒–—]/g, '-');
  if (s.includes('-')) neg = true;
  const thousands = decimal === ',' ? '.' : ',';
  s = s.replace(/[^\d.,]/g, '').split(thousands).join('');
  if (decimal === ',') s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Erkennt das Datumsformat einer Spalte (Tag zuerst ist Standard). */
export function detectDateFormat(samples: string[]): DateFormat {
  let dmy = 0;
  let mdy = 0;
  for (const raw of samples) {
    const m = raw.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    if (!m) continue;
    if (Number(m[1]) > 12) dmy++;
    if (Number(m[2]) > 12) mdy++;
  }
  return mdy > dmy ? 'MDY' : 'DMY';
}

/** Datum → `YYYY-MM-DD` oder null. */
export function parseDate(raw: string, fmt: DateFormat = 'auto'): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (fmt === 'MDY') return ymd(y, a, b);
    if (fmt === 'auto' && b > 12 && a <= 12) return ymd(y, a, b);
    return ymd(y, b, a);
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  // „7. Dez. 2026“ / „07 Dec 2026“
  const months: Record<string, number> = {
    jan: 1, feb: 2, mar: 3, mär: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12,
    ene: 1, abr: 4, ago: 8, dic: 12
  };
  m = s.toLowerCase().match(/^(\d{1,2})\.?\s+([a-zäé]{3})[a-zäé]*\.?\s+(\d{4})/);
  if (m && months[m[2]]) return ymd(Number(m[3]), months[m[2]], Number(m[1]));
  return null;
}
