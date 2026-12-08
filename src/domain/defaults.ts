import type { Category, Kind, Rule } from './types';

type Def = [id: string, name: string, icon: string, color: string, excluded?: boolean];

const EXPENSE: Def[] = [
  ['lebensmittel', 'Lebensmittel', '🛒', '#16a34a'],
  ['restaurant', 'Restaurant & Café', '🍽️', '#ea580c'],
  ['wohnen', 'Wohnen & Miete', '🏠', '#2563eb'],
  ['energie', 'Nebenkosten & Energie', '💡', '#ca8a04'],
  ['mobilitaet', 'Mobilität', '🚗', '#0891b2'],
  ['reisen', 'Reisen', '✈️', '#7c3aed'],
  ['shopping', 'Shopping', '🛍️', '#db2777'],
  ['gesundheit', 'Gesundheit & Drogerie', '💊', '#dc2626'],
  ['freizeit', 'Freizeit & Kultur', '🎬', '#9333ea'],
  ['abos', 'Abos & Medien', '📺', '#4f46e5'],
  ['versicherung', 'Versicherungen', '🛡️', '#475569'],
  ['bildung', 'Bildung', '📚', '#0d9488'],
  ['geschenke', 'Geschenke & Spenden', '🎁', '#e11d48'],
  ['gebuehren', 'Gebühren & Steuern', '🧾', '#64748b'],
  ['sonstiges', 'Sonstiges', '📦', '#94a3b8'],
  ['bargeld', 'Bargeldabhebung', '🏧', '#78716c', true],
  ['sparen', 'Sparen & Investieren', '📊', '#0f766e', true],
  ['umbuchung', 'Umbuchung (eigenes Konto)', '🔁', '#6b7280', true]
];

const INCOME: Def[] = [
  ['gehalt', 'Gehalt & Lohn', '💼', '#059669'],
  ['zinsen', 'Zinsen & Dividenden', '📈', '#0284c7'],
  ['erstattung', 'Erstattungen', '↩️', '#65a30d'],
  ['geschenk-ein', 'Geschenke', '🎁', '#d97706'],
  ['verkauf', 'Verkäufe', '🏷️', '#7c3aed'],
  ['sonstige-ein', 'Sonstige Einnahmen', '💰', '#94a3b8'],
  ['umbuchung-ein', 'Umbuchung (eigenes Konto)', '🔁', '#6b7280', true]
];

export const DEFAULT_EXPENSE_CATEGORY = 'sonstiges';
export const DEFAULT_INCOME_CATEGORY = 'sonstige-ein';

export function defaultCategoryFor(kind: Kind): string {
  return kind === 'expense' ? DEFAULT_EXPENSE_CATEGORY : DEFAULT_INCOME_CATEGORY;
}

function build(defs: Def[], kind: Kind, offset: number): Category[] {
  return defs.map(([id, name, icon, color, excluded], i) => ({
    id,
    name,
    kind,
    icon,
    color,
    excluded: !!excluded,
    archived: false,
    order: offset + i
  }));
}

export function defaultCategories(): Category[] {
  return [...build(EXPENSE, 'expense', 0), ...build(INCOME, 'income', 100)];
}

type RuleDef = [pattern: string, categoryId: string, kind?: Kind];

const RULES: RuleDef[] = [
  ['rewe|edeka| aldi|lidl| netto|penny|kaufland|mercadona|carrefour|eroski|alcampo| spar ', 'lebensmittel', 'expense'],
  ['dm-drogerie|dm drogerie|rossmann|mueller drog|apotheke|farmacia', 'gesundheit', 'expense'],
  ['lieferando| wolt|glovo|uber eats|mcdonald|burger king|starbucks|restaurant| cafe| bar |vapiano', 'restaurant', 'expense'],
  [' aral|shell| esso| jet |totalenergies|repsol|cepsa| bp |tankstelle|gasolinera|db vertrieb|deutsche bahn| bvg| mvv| hvv|renfe| uber | uber*| bolt|free now|flixbus|parkhaus|parking', 'mobilitaet', 'expense'],
  ['lufthansa|ryanair|easyjet|vueling|iberia|eurowings|booking.com|airbnb|hotel|expedia', 'reisen', 'expense'],
  ['amazon|zalando|ikea|mediamarkt|saturn| otto |h&m| zara|primark|decathlon|el corte ingles', 'shopping', 'expense'],
  ['netflix|spotify|disney|apple.com|google play|youtube|audible|dazn|prime video|chatgpt|openai|anthropic', 'abos', 'expense'],
  ['miete|alquiler|hausverwaltung|wohnungsbau', 'wohnen', 'expense'],
  ['stadtwerke|vattenfall|e.on|eon |iberdrola|endesa|naturgy|telekom|vodafone|o2 |movistar|1&1', 'energie', 'expense'],
  ['allianz|huk|axa|ergo|versicherung|seguro|mapfre|debeka', 'versicherung', 'expense'],
  ['geldautomat|bargeldauszahlung|bargeldabhebung|cash withdrawal|atm |cajero|reintegro', 'bargeld', 'expense'],
  ['sparplan|savings plan|saveback|wertpapier|kauf order|buy trade|round up', 'sparen', 'expense'],
  ['gehalt|lohn|bezüge|nomina|nómina|salary', 'gehalt', 'income'],
  ['zinsen|interest|dividende|dividend|intereses', 'zinsen', 'income'],
  ['erstattung|rückerstattung|refund|gutschrift retoure|devolución|devolucion', 'erstattung', 'income']
];

export function defaultRules(): Rule[] {
  return RULES.map(([pattern, categoryId, kind], i) => ({
    id: `r-default-${i}`,
    pattern,
    action: 'category' as const,
    categoryId,
    kind,
    order: i
  }));
}
