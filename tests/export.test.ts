import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/export/export';
import { defaultCategories } from '../src/domain/defaults';
import type { Transaction } from '../src/domain/types';

const tx: Transaction = {
  id: 't1',
  kind: 'expense',
  date: '2026-11-20',
  merchant: 'Taxi "Yellow", NYC',
  description: '',
  categoryId: 'mobilitaet',
  amountMinor: 3800,
  currency: 'USD',
  fxRate: 0.8621,
  fxDate: '2026-11-20',
  fxSource: 'ecb',
  eurMinor: 3276,
  paymentMethod: 'Bar',
  notes: 'Flughafen',
  tags: ['urlaub'],
  source: 'manual',
  account: '',
  createdAt: 0,
  updatedAt: 0
};

describe('CSV-Export', () => {
  it('Standard: BOM, Komma, Punkt-Dezimal, korrektes Quoting', () => {
    const csv = toCsv([tx], defaultCategories(), 'standard');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe(
      'id,date,type,merchant,description,category,original_amount,original_currency,fx_rate_to_eur,fx_date,fx_source,eur_amount,payment_method,source,account,tags,notes,merchant_group'
    );
    expect(lines[1]).toBe('t1,2026-11-20,expense,"Taxi ""Yellow"", NYC",,Mobilität,38.00,USD,0.862100,2026-11-20,ecb,32.76,Bar,manual,,urlaub,Flughafen,"Taxi ""Yellow"", NYC"');
  });

  it('Excel-DE: Semikolon und Dezimalkomma', () => {
    const csv = toCsv([tx], defaultCategories(), 'excel-de');
    expect(csv).toContain(';38,00;USD;0,862100;');
    expect(csv).toContain(';32,76;');
  });
});
