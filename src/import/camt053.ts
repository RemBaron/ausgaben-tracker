/**
 * CAMT.053 (ISO 20022 Kontoauszug, XML) – Standardformat deutscher/europäischer Banken.
 * Unterstützt die Versionen camt.053.001.02 bis .08 (Namespaces werden ignoriert).
 */
import type { RawEntry } from './draft';
import { toMinor, isCurrencyCode } from '../domain/money';

function kids(el: Element, name: string): Element[] {
  return Array.from(el.children).filter((c) => c.localName === name);
}

function child(el: Element | null | undefined, ...path: string[]): Element | null {
  let cur: Element | null = el ?? null;
  for (const p of path) {
    if (!cur) return null;
    cur = kids(cur, p)[0] ?? null;
  }
  return cur;
}

/** Alle Nachfahren mit diesem lokalen Namen – unabhängig vom Namespace/Präfix. */
function desc(el: Element | Document | null | undefined, name: string): Element[] {
  if (!el) return [];
  return Array.from(el.getElementsByTagName('*')).filter((e) => e.localName === name);
}

const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Name einer Partei (Cdtr/Dbtr), egal ob direkt <Nm> oder <Pty><Nm> (ab Version .08). */
function partyName(rltdPties: Element | null, role: 'Cdtr' | 'Dbtr'): string {
  const p = child(rltdPties, role);
  if (!p) return '';
  return text(child(p, 'Nm')) || text(child(p, 'Pty', 'Nm'));
}

export function isCamtXml(text: string): boolean {
  return /<\s*(\w+:)?Document[\s>]/.test(text.slice(0, 2000)) && /camt\.05[234]/.test(text.slice(0, 3000));
}

export function parseCamt053(xml: string): RawEntry[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Die XML-Datei ist fehlerhaft.');
  const entries = desc(doc, 'Ntry');
  if (!entries.length) throw new Error('Keine Buchungen (<Ntry>) in der Datei gefunden.');
  const out: RawEntry[] = [];
  entries.forEach((n, i) => {
    if (text(child(n, 'RvslInd')) === 'true') return; // Stornos überspringen
    const status = text(child(n, 'Sts', 'Cd')) || text(child(n, 'Sts'));
    if (status && status !== 'BOOK') return; // nur gebuchte Umsätze

    const amtEl = child(n, 'Amt');
    const currencyRaw = (amtEl?.getAttribute('Ccy') ?? 'EUR').toUpperCase();
    const currency = isCurrencyCode(currencyRaw) ? currencyRaw : 'EUR';
    const value = Number(text(amtEl));
    const isDebit = text(child(n, 'CdtDbtInd')) === 'DBIT';
    const dateRaw = text(child(n, 'BookgDt', 'Dt')) || text(child(n, 'BookgDt', 'DtTm')) || text(child(n, 'ValDt', 'Dt'));
    const date = dateRaw.slice(0, 10);

    const tx = desc(n, 'TxDtls')[0] ?? null;
    const rp = tx ? child(tx, 'RltdPties') : null;
    const merchant = (isDebit ? partyName(rp, 'Cdtr') : partyName(rp, 'Dbtr')) || text(child(n, 'AddtlNtryInf')).slice(0, 60);
    const remittance = desc(tx ?? n, 'Ustrd').map(text).filter(Boolean).join(' ');
    const addInfo = text(child(n, 'AddtlNtryInf'));
    const description = remittance || addInfo;
    const ref = text(child(n, 'AcctSvcrRef')) || text(child(n, 'NtryRef')) || (tx ? text(desc(tx, 'AcctSvcrRef')[0]) : '');

    const base = { line: i + 1, raw: [], merchant, description: description === merchant ? '' : description, currency, categoryHint: '', ref: ref || undefined };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      out.push({ ...base, date: '', kind: 'expense', amountMinor: 0, error: 'Buchungsdatum fehlt' });
      return;
    }
    if (!Number.isFinite(value) || value === 0) {
      out.push({ ...base, date, kind: 'expense', amountMinor: 0, error: 'Betrag fehlt' });
      return;
    }
    out.push({ ...base, date, kind: isDebit ? 'expense' : 'income', amountMinor: toMinor(Math.abs(value), currency) });
  });
  return out;
}
