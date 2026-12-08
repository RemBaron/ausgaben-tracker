import { describe, expect, it } from 'vitest';
import { detectDateFormat, detectDecimal, parseAmount, parseDate } from '../src/import/parse';
import { parseUserAmount, toEurMinor, toMinor, formatEur } from '../src/domain/money';

describe('parseAmount', () => {
  it('liest deutsche Beträge', () => {
    expect(parseAmount('-1.234,56', ',')).toBe(-1234.56);
    expect(parseAmount('12,00 €', ',')).toBe(12);
    expect(parseAmount('12,00-', ',')).toBe(-12);
    expect(parseAmount('−7,50', ',')).toBe(-7.5);
  });
  it('liest englische Beträge', () => {
    expect(parseAmount('1,234.56', '.')).toBe(1234.56);
    expect(parseAmount('(12.00)', '.')).toBe(-12);
    expect(parseAmount('+5.5 EUR', '.')).toBe(5.5);
  });
  it('liefert null bei Unsinn', () => {
    expect(parseAmount('', ',')).toBeNull();
    expect(parseAmount('abc', ',')).toBeNull();
  });
});

describe('detectDecimal', () => {
  it('erkennt Komma', () => expect(detectDecimal(['-12,50', '1.200,00', '3,99'])).toBe(','));
  it('erkennt Punkt', () => expect(detectDecimal(['-12.50', '1,200.00', '3.99'])).toBe('.'));
});

describe('parseDate', () => {
  it('versteht gängige Formate', () => {
    expect(parseDate('07.12.2026')).toBe('2026-12-07');
    expect(parseDate('07.12.26')).toBe('2026-12-07');
    expect(parseDate('2026-12-07')).toBe('2026-12-07');
    expect(parseDate('2026-12-07T10:00:00Z')).toBe('2026-12-07');
    expect(parseDate('07/12/2026', 'DMY')).toBe('2026-12-07');
    expect(parseDate('12/07/2026', 'MDY')).toBe('2026-12-07');
    expect(parseDate('20261207')).toBe('2026-12-07');
    expect(parseDate('7 Dez 2026')).toBe('2026-12-07');
  });
  it('lehnt ungültige Daten ab', () => {
    expect(parseDate('31.02.2026')).toBeNull();
    expect(parseDate('Kontostand')).toBeNull();
  });
  it('erkennt MDY', () => expect(detectDateFormat(['12/31/2026', '01/15/2026'])).toBe('MDY'));
});

describe('money', () => {
  it('parst Benutzereingaben', () => {
    expect(parseUserAmount('12,5')).toBe(12.5);
    expect(parseUserAmount('12.50')).toBe(12.5);
    expect(parseUserAmount('1.234,56')).toBe(1234.56);
    expect(parseUserAmount('1,234.56')).toBe(1234.56);
    expect(parseUserAmount('x')).toBeNull();
  });
  it('rechnet in Euro-Cent um', () => {
    expect(toMinor(10.005, 'EUR')).toBe(1001);
    expect(toMinor(1500, 'JPY')).toBe(1500);
    expect(toEurMinor(1000, 'USD', 0.9)).toBe(900);
    expect(toEurMinor(1500, 'JPY', 0.0062)).toBe(930);
    expect(toEurMinor(1234, 'EUR', 1)).toBe(1234);
  });
  it('formatiert deutsch', () => {
    expect(formatEur(123456).replace(/\s/g, ' ')).toBe('1.234,56 €');
  });
});
