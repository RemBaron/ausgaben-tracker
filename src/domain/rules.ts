import type { Kind, Rule, Transaction } from './types';

export interface RuleMatch {
  action: 'category' | 'ignore';
  categoryId?: string;
  rule: Rule;
}

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Erste passende Regel (Reihenfolge = `order`). Suchtext: Händler + Verwendungszweck. */
export function matchRule(rules: Rule[], kind: Kind, merchant: string, description: string): RuleMatch | null {
  // Leerzeichen am Rand, damit Muster wie „bp “ oder „ jet “ auch am Textende greifen
  const hay = ` ${normalizeText(`${merchant} ${description}`)} `;
  const sorted = [...rules].sort((a, b) => a.order - b.order);
  for (const rule of sorted) {
    if (rule.kind && rule.kind !== kind) continue;
    // Ein Leerzeichen am Anfang/Ende eines Begriffs bedeutet „Wortgrenze“ (z. B. „ uber“ trifft nicht „Überweisung“)
    const terms = rule.pattern
      .split('|')
      .filter((t) => t.trim().length > 0)
      .map((t) => (/^\s/.test(t) ? ' ' : '') + normalizeText(t) + (/\s$/.test(t) ? ' ' : ''));
    if (terms.some((t) => hay.includes(t))) {
      return { action: rule.action, categoryId: rule.categoryId, rule };
    }
  }
  return null;
}

/** Normalisierter Händlername für das „Lernen“ aus der Historie. */
export function merchantKey(merchant: string): string {
  return normalizeText(merchant)
    .replace(/\d{4,}/g, '')
    .replace(/[^a-z0-9äöüß ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/** Map Händler → zuletzt verwendete Kategorie (je Richtung). */
export function buildHistory(txs: Transaction[]): Map<string, string> {
  const map = new Map<string, { cat: string; at: number }>();
  for (const t of txs) {
    const k = `${t.kind}|${merchantKey(t.merchant)}`;
    if (!merchantKey(t.merchant)) continue;
    const prev = map.get(k);
    if (!prev || t.updatedAt > prev.at) map.set(k, { cat: t.categoryId, at: t.updatedAt });
  }
  return new Map([...map].map(([k, v]) => [k, v.cat]));
}

/**
 * Kategorie vorschlagen: zuerst Historie (was der Nutzer für diesen Händler gewählt hat),
 * dann Regeln, sonst Standardkategorie.
 */
export function suggestCategory(
  rules: Rule[],
  history: Map<string, string>,
  kind: Kind,
  merchant: string,
  description: string,
  fallback: string
): { categoryId: string; ignore: boolean } {
  const ruleHit = matchRule(rules, kind, merchant, description);
  if (ruleHit?.action === 'ignore') return { categoryId: fallback, ignore: true };
  const hist = history.get(`${kind}|${merchantKey(merchant)}`);
  if (hist) return { categoryId: hist, ignore: false };
  if (ruleHit?.categoryId) return { categoryId: ruleHit.categoryId, ignore: false };
  return { categoryId: fallback, ignore: false };
}
