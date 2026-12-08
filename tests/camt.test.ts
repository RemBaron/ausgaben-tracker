// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isCamtXml, parseCamt053 } from '../src/import/camt053';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
  <BkToCstmrStmt>
    <Stmt>
      <Ntry>
        <Amt Ccy="EUR">54.20</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-11-03</Dt></BookgDt>
        <AcctSvcrRef>REF-0001</AcctSvcrRef>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>REWE Markt GmbH</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>Kartenzahlung REWE Berlin</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">3200.00</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Sts><Cd>BOOK</Cd></Sts>
        <BookgDt><Dt>2026-11-05</Dt></BookgDt>
        <NtryDtls><TxDtls>
          <RltdPties><Dbtr><Pty><Nm>Arbeitgeber GmbH</Nm></Pty></Dbtr></RltdPties>
          <RmtInf><Ustrd>Gehalt November</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">10.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <Sts><Cd>PDNG</Cd></Sts>
        <BookgDt><Dt>2026-11-06</Dt></BookgDt>
      </Ntry>
    </Stmt>
  </BkToCstmrStmt>
</Document>`;

describe('CAMT.053', () => {
  it('erkennt das Format', () => expect(isCamtXml(XML)).toBe(true));

  it('liest gebuchte Umsätze', () => {
    const e = parseCamt053(XML);
    expect(e).toHaveLength(2); // vorgemerkte Buchung wird übersprungen
    expect(e[0]).toMatchObject({ date: '2026-11-03', kind: 'expense', amountMinor: 5420, merchant: 'REWE Markt GmbH', ref: 'REF-0001' });
    expect(e[0].description).toContain('Kartenzahlung');
    expect(e[1]).toMatchObject({ kind: 'income', amountMinor: 320000, merchant: 'Arbeitgeber GmbH' });
  });
});
