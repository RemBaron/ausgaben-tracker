/**
 * Händler zusammenfassen: Verschiedene Schreibweisen desselben Händlers
 * („AMZN Mktp ES*2K3“, „Amazon EU S.a.r.l.“) werden unter einem Anzeigenamen geführt.
 *
 * Die gespeicherten Buchungen bleiben unverändert – es wird nur für Anzeige und
 * Auswertungen ein Gruppenname berechnet. Eigene Zuordnungen des Nutzers liegen
 * als `MerchantAlias` (Rohschlüssel → Anzeigename) in der Datenbank.
 */
import { normalizeText } from './rules';
import type { MerchantAlias, Transaction } from './types';

/** Bekannte Marken: Muster auf dem normalisierten Text → Anzeigename. */
const BRANDS: [RegExp, string][] = [
  [/\b(amzn|amazon)\b/, 'Amazon'],
  [/\bmercadona\b/, 'Mercadona'],
  [/\bcarrefour\b/, 'Carrefour'],
  [/\blidl\b/, 'Lidl'],
  [/\baldi\b/, 'Aldi'],
  [/\brewe\b/, 'Rewe'],
  [/\bedeka\b/, 'Edeka'],
  [/\bnetto\b/, 'Netto'],
  [/\bkaufland\b/, 'Kaufland'],
  [/\bpenny\b/, 'Penny'],
  [/\balcampo\b/, 'Alcampo'],
  [/\beroski\b/, 'Eroski'],
  [/\bconsum\b/, 'Consum'],
  [/\bhipercor\b/, 'Hipercor'],
  [/\bcorte ingles\b/, 'El Corte Inglés'],
  [/\bdm(-| )?drogerie\b/, 'dm'],
  [/\brossmann\b/, 'Rossmann'],
  [/\bikea\b/, 'IKEA'],
  [/\bprimark\b/, 'Primark'],
  [/\bdecathlon\b/, 'Decathlon'],
  [/\bleroy merlin\b/, 'Leroy Merlin'],
  [/\bmedia ?markt\b/, 'MediaMarkt'],
  [/\bnetflix\b/, 'Netflix'],
  [/\bspotify\b/, 'Spotify'],
  [/\bdisney ?plus\b|\bdisney\+/, 'Disney+'],
  [/\bapple\.com|\bapple\b/, 'Apple'],
  [/\bgoogle\b/, 'Google'],
  [/\bmicrosoft\b|\bxbox\b/, 'Microsoft'],
  [/\buber ?eats\b/, 'Uber Eats'],
  [/^uber\b|\buber (trip|bv|\*)/, 'Uber'],
  [/\bcabify\b/, 'Cabify'],
  [/\bbolt\b/, 'Bolt'],
  [/\bglovo\b/, 'Glovo'],
  [/\bjust ?eat\b/, 'Just Eat'],
  [/\blieferando\b/, 'Lieferando'],
  [/\bmc ?donald'?s?\b/, "McDonald's"],
  [/\bburger king\b/, 'Burger King'],
  [/\bstarbucks\b/, 'Starbucks'],
  [/\brepsol\b/, 'Repsol'],
  [/\bcepsa\b|\bmoeve\b/, 'Cepsa/Moeve'],
  [/\bshell\b/, 'Shell'],
  [/\baral\b/, 'Aral'],
  [/\brenfe\b/, 'Renfe'],
  [/\bryanair\b/, 'Ryanair'],
  [/\bvueling\b/, 'Vueling'],
  [/\biberia\b/, 'Iberia'],
  [/\blufthansa\b/, 'Lufthansa'],
  [/\bdeutsche bahn\b|\bdb vertrieb\b|\bdb fernverkehr\b/, 'Deutsche Bahn'],
  [/\bbooking\.com\b|\bbooking com\b/, 'Booking.com'],
  [/\bairbnb\b/, 'Airbnb'],
  [/\bzara\b/, 'Zara'],
  [/\bh ?& ?m\b|\bhennes\b/, 'H&M'],
  [/\bvodafone\b/, 'Vodafone'],
  [/\bmovistar\b/, 'Movistar'],
  [/\borange\b/, 'Orange'],
  [/\bdigi ?mobil\b|\bdigi spain\b/, 'Digi'],
  [/\biberdrola\b/, 'Iberdrola'],
  [/\bendesa\b/, 'Endesa'],
  [/\bnaturgy\b/, 'Naturgy']
];

/** Füllwörter und Zahlungs-Präfixe, die nichts über den Händler aussagen. */
const PREFIXES = [
  /^(compra|pago|cargo|adeudo|recibo) (con |en |de )?(tarjeta|tarj\.?)?( credito| debito)?( en| de)?\s*/,
  /^(compra|pago) (en |a )\s*/,
  /^(card payment|payment|purchase|pos) (to |at )?\s*/,
  /^(kartenzahlung|kartenumsatz|lastschrift|zahlung|einkauf|gutschrift|ueberweisung|überweisung)( an| von| bei)?\s*/,
  /^(paypal|sumup|sq|zettle|izettle|stripe|klarna) ?\*\s*/,
  /^(paypal) (europe )?(s a r l )?/
];
const LEGAL = new Set([
  'sl', 'slu', 'sa', 'sau', 'sll', 'scp', 'cb', 'gmbh', 'ag', 'kg', 'ohg', 'ug', 'ev', 'mbh', 'co', 'ltd', 'limited', 'inc', 'llc', 'bv', 'nv',
  'srl', 'sarl', 'sas', 'spa', 'plc', 'eu', 'es', 'de', 'com', 'www', 'mktp', 'marketplace', 'mkt', 'online', 'shop', 'store', 'tienda'
]);
const STOP = new Set(['el', 'la', 'los', 'las', 'the', 'der', 'die', 'das', 'le', 'les', 'y', 'und', 'and', 'del', 'en', 'bei', 'im']);

function clean(raw: string): string {
  let s = normalizeText(raw);
  for (const p of PREFIXES) s = s.replace(p, '');
  return s;
}

/** Bekannte Marke im Text? */
export function brandOf(raw: string): string | null {
  const s = clean(raw);
  for (const [re, name] of BRANDS) if (re.test(s)) return name;
  return null;
}

/**
 * Automatischer Gruppenschlüssel: ohne Zahlungs-Präfixe, Zahlen, Rechtsformen und Füllwörter,
 * die ersten zwei aussagekräftigen Wörter. „MERCADONA 1234 MADRID“ und „Mercadona Madrid“ → gleich.
 */
export function rawKey(raw: string): string {
  const words = clean(raw)
    .replace(/[*#/\\_.,;:()'"!?+-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/\d/.test(w) && !LEGAL.has(w) && !STOP.has(w));
  return words.slice(0, 2).join(' ');
}

/** Schlüssel, unter dem eigene Zuordnungen gespeichert werden. */
export function aliasKey(raw: string): string {
  return rawKey(raw) || normalizeText(raw);
}

export interface MerchantGroup {
  /** stabile Gruppen-ID: `a:` eigener Name, `b:` Marke, `k:` automatischer Schlüssel */
  id: string;
  name: string;
  /** Rohschlüssel (rawKey) aller Schreibweisen */
  keys: string[];
  /** Original-Schreibweisen mit Anzahl */
  variants: { raw: string; count: number }[];
  count: number;
  expense: number;
  income: number;
  lastDate: string;
}

export interface MerchantIndex {
  /** Anzeigename für einen Roh-Händlernamen (leer → leer) */
  name: (raw: string) => string;
  /** Gruppen-ID für einen Roh-Händlernamen */
  groupId: (raw: string) => string;
  groups: MerchantGroup[];
  byId: Map<string, MerchantGroup>;
}

function aliasId(name: string): string {
  return 'a:' + normalizeText(name);
}

/** Baut den Index aus allen Buchungen und den gespeicherten Zuordnungen. */
export function buildMerchantIndex(txs: Pick<Transaction, 'merchant' | 'kind' | 'eurMinor' | 'date'>[], aliases: MerchantAlias[]): MerchantIndex {
  const aliasMap = new Map(aliases.map((a) => [a.key, a.name]));
  const resolveCache = new Map<string, { id: string; key: string; fixed: string | null }>();

  const resolve = (raw: string) => {
    let r = resolveCache.get(raw);
    if (r) return r;
    const key = aliasKey(raw);
    const alias = aliasMap.get(key);
    if (alias) r = { id: aliasId(alias), key, fixed: alias };
    else {
      const brand = brandOf(raw);
      r = brand ? { id: 'b:' + brand.toLowerCase(), key, fixed: brand } : { id: 'k:' + key, key, fixed: null };
    }
    resolveCache.set(raw, r);
    return r;
  };

  const groups = new Map<string, MerchantGroup & { variantMap: Map<string, number>; keySet: Set<string> }>();
  for (const t of txs) {
    const raw = t.merchant.trim();
    if (!raw) continue;
    const r = resolve(raw);
    let g = groups.get(r.id);
    if (!g) {
      g = { id: r.id, name: r.fixed ?? raw, keys: [], variants: [], count: 0, expense: 0, income: 0, lastDate: '', variantMap: new Map(), keySet: new Set() };
      groups.set(r.id, g);
    }
    g.count++;
    if (t.kind === 'expense') g.expense += t.eurMinor;
    else g.income += t.eurMinor;
    if (t.date > g.lastDate) g.lastDate = t.date;
    g.variantMap.set(raw, (g.variantMap.get(raw) ?? 0) + 1);
    g.keySet.add(r.key);
  }

  const out: MerchantGroup[] = [];
  for (const g of groups.values()) {
    const variants = [...g.variantMap].map(([raw, count]) => ({ raw, count })).sort((a, b) => b.count - a.count || a.raw.length - b.raw.length);
    // Ohne festen Namen: Schreibweise ohne Nummern bevorzugen, sonst die häufigste; Referenznummern weglassen
    const best = variants.find((v) => !/\d{3,}/.test(v.raw)) ?? variants[0];
    const name = g.id.startsWith('k:') ? displayFromRaw(best.raw) : g.name;
    out.push({ id: g.id, name, keys: [...g.keySet], variants, count: g.count, expense: g.expense, income: g.income, lastDate: g.lastDate });
  }
  const byId = new Map(out.map((g) => [g.id, g]));

  return {
    groups: out,
    byId,
    groupId: (raw) => (raw.trim() ? resolve(raw.trim()).id : ''),
    name: (raw) => {
      const s = raw.trim();
      if (!s) return '';
      const r = resolve(s);
      return byId.get(r.id)?.name ?? r.fixed ?? s;
    }
  };
}

/** Anzeigename aus einer Rohschreibweise: Referenznummern (*2K3, 0042) weg, schön geschrieben. */
export function displayFromRaw(raw: string): string {
  const s = raw
    .replace(/^(paypal|sumup|sq|zettle|izettle|stripe|klarna)\s?\*\s*/i, '')
    .replace(/\*\S*\d\S*/g, ' ')
    .replace(/\*/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/\d{3,}/.test(w))
    .join(' ');
  return prettify(s || raw);
}

/** „MERCADONA MADRID“ → „Mercadona Madrid“; gemischte Schreibweise bleibt. */
export function prettify(raw: string): string {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (s !== s.toUpperCase() || !/[A-ZÄÖÜÑ]/.test(s)) return s;
  return s.toLowerCase().replace(/(^|[\s\-/&(])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase());
}

/**
 * Vorschläge für Gruppen, die vermutlich derselbe Händler sind:
 * gleiches erstes Wort (mind. 4 Buchstaben), aber unterschiedliche Gruppen.
 */
export function mergeSuggestions(groups: MerchantGroup[], ignored: string[] = []): [MerchantGroup, MerchantGroup][] {
  const ign = new Set(ignored);
  const byFirst = new Map<string, MerchantGroup[]>();
  for (const g of groups) {
    const first = (g.keys[0] ?? '').split(' ')[0];
    if (first.length < 4) continue;
    const list = byFirst.get(first) ?? [];
    list.push(g);
    byFirst.set(first, list);
  }
  const out: [MerchantGroup, MerchantGroup][] = [];
  for (const list of byFirst.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => b.count - a.count);
    for (let i = 1; i < list.length; i++) {
      // Beide mit eigenem Namen → der Nutzer hat schon entschieden (z. B. nach „Lösen“)
      if (list[0].id.startsWith('a:') && list[i].id.startsWith('a:')) continue;
      if (!ign.has(pairKey(list[0].id, list[i].id))) out.push([list[0], list[i]]);
    }
  }
  return out.sort((a, b) => b[0].count + b[1].count - (a[0].count + a[1].count));
}

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|');
}
