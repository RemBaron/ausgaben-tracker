/** Schnellauswahl im Erfassungsdialog. */
export const QUICK_CURRENCIES = ['EUR', 'USD', 'CAD', 'GBP', 'CHF'];

/** Häufige Währungen als Fallback, falls Intl.supportedValuesOf fehlt. */
const COMMON = [
  'EUR', 'USD', 'CAD', 'GBP', 'CHF', 'JPY', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON',
  'TRY', 'CNY', 'HKD', 'SGD', 'THB', 'INR', 'IDR', 'MYR', 'PHP', 'KRW', 'ILS', 'ZAR', 'MXN', 'BRL', 'ARS',
  'CLP', 'COP', 'PEN', 'AED', 'SAR', 'QAR', 'EGP', 'MAD', 'ISK', 'RSD', 'VND', 'TWD'
];

export function allCurrencyCodes(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  try {
    if (typeof intl.supportedValuesOf === 'function') return intl.supportedValuesOf('currency');
  } catch {
    /* ignore */
  }
  return [...COMMON].sort();
}

let names: Intl.DisplayNames | null | undefined;
export function currencyName(code: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(['de'], { type: 'currency' });
    } catch {
      names = null;
    }
  }
  try {
    return names?.of(code) ?? code;
  } catch {
    return code;
  }
}
