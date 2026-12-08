import { describe, expect, it } from 'vitest';
import { brandOf, displayFromRaw, buildMerchantIndex, mergeSuggestions, prettify, rawKey } from '../src/domain/merchants';
import { backupReminder } from '../src/export/export';

const tx = (merchant: string, eur = 1000, kind: 'expense' | 'income' = 'expense', date = '2026-12-01') => ({ merchant, eurMinor: eur, kind, date });

describe('Händler zusammenfassen', () => {
  it('erkennt bekannte Marken trotz Zusatztext', () => {
    expect(brandOf('AMZN Mktp ES*2K3LM8')).toBe('Amazon');
    expect(brandOf('Amazon EU S.a.r.l.')).toBe('Amazon');
    expect(brandOf('COMPRA TARJ. MERCADONA 1234 MADRID')).toBe('Mercadona');
    expect(brandOf('PAYPAL *NETFLIX')).toBe('Netflix');
    expect(brandOf('Uber Eats')).toBe('Uber Eats');
    expect(brandOf('Überweisung Miete')).toBeNull();
    expect(brandOf('Bar Pepe')).toBeNull();
  });

  it('Schlüssel ohne Präfixe, Zahlen und Rechtsformen', () => {
    expect(rawKey('CAFETERIA LUNA S.L. 0042')).toBe('cafeteria luna');
    expect(rawKey('Cafeteria Luna')).toBe('cafeteria luna');
    expect(rawKey('Kartenzahlung Bäckerei Müller GmbH')).toBe('backerei muller');
  });

  it('fasst Schreibweisen zusammen und wählt einen schönen Namen', () => {
    const idx = buildMerchantIndex(
      [tx('AMZN Mktp ES*2K3'), tx('Amazon EU S.a.r.l.'), tx('CAFETERIA LUNA S.L. 0042'), tx('CAFETERIA LUNA S.L. 0042'), tx('Cafeteria Luna')],
      []
    );
    expect(idx.name('AMZN Mktp ES*2K3')).toBe('Amazon');
    expect(idx.name('Cafeteria Luna')).toBe('Cafeteria Luna');
    expect(idx.groupId('Cafeteria Luna')).toBe(idx.groupId('CAFETERIA LUNA S.L. 0042'));
    expect(idx.groups.length).toBe(2);
    expect(idx.byId.get(idx.groupId('Amazon EU S.a.r.l.'))!.count).toBe(2);
  });

  it('eigene Zuordnung hat Vorrang', () => {
    const idx = buildMerchantIndex([tx('Bar Pepe'), tx('Bar Pepe Centro'), tx('AMZN Mktp ES')], [
      { key: 'bar pepe', name: 'Pepe', updatedAt: 0 },
      { key: 'amzn', name: 'Amazon Marketplace', updatedAt: 0 }
    ]);
    expect(idx.name('Bar Pepe Centro')).toBe('Pepe');
    expect(idx.name('AMZN Mktp ES')).toBe('Amazon Marketplace');
  });

  it('schlägt ähnliche Händler zum Zusammenführen vor', () => {
    const idx = buildMerchantIndex([tx('Panaderia Rosa'), tx('Panaderia Rosa'), tx('Panaderia Calle Mayor'), tx('Bar Pepe')], []);
    const s = mergeSuggestions(idx.groups);
    expect(s.length).toBe(1);
    expect(s[0][0].name).toBe('Panaderia Rosa');
    expect(mergeSuggestions(idx.groups, [[s[0][0].id, s[0][1].id].sort().join('|')]).length).toBe(0);
  });

  it('prettify nur bei reinen Großbuchstaben', () => {
    expect(prettify('MERCADONA MADRID')).toBe('Mercadona Madrid');
    expect(prettify('dm Drogerie')).toBe('dm Drogerie');
    expect(displayFromRaw('BAR EL SOL 00421')).toBe('Bar El Sol');
    expect(displayFromRaw('SQ *CAFE CENTRAL')).toBe('Cafe Central');
    expect(displayFromRaw('Tienda Sol*X7K2P9')).toBe('Tienda Sol');
  });
});

describe('Backup-Erinnerung', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 8);
  it('erinnert nach 30 Tagen bzw. wenn noch nie gesichert', () => {
    expect(backupReminder(now - 31 * day, undefined, 10, now)).toEqual({ show: true, days: 31 });
    expect(backupReminder(now - 5 * day, undefined, 10, now).show).toBe(false);
    expect(backupReminder(undefined, undefined, 10, now)).toEqual({ show: true, days: null });
    expect(backupReminder(undefined, undefined, 2, now).show).toBe(false);
  });
  it('„Später“ pausiert die Erinnerung', () => {
    expect(backupReminder(now - 40 * day, now + day, 10, now).show).toBe(false);
  });
});
