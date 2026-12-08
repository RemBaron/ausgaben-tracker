import { useState } from 'preact/hooks';
import type { Transaction } from '../../domain/types';
import { useApp } from '../context';
import { Segmented, Sheet } from '../components';
import { Icon } from '../icons';
import { exportFileName, shareOrDownload, toCsv, toJson, type CsvDialect } from '../../export/export';
import { sortTx, totals } from '../../domain/stats';
import { formatEur } from '../../domain/money';
import { toast, toastError } from '../toast';
import { useStoredState } from '../hooks';

/** Export-Dialog: CSV (UTF-8 BOM) oder JSON, über Teilen-Menü oder Download. */
export function ExportSheet({ txs, scopeLabel, onClose }: { txs: Transaction[]; scopeLabel: string; onClose: () => void }) {
  const { categories, cats, merchants } = useApp();
  const [format, setFormat] = useStoredState<'csv' | 'json'>('export.format', 'csv');
  const [dialect, setDialect] = useStoredState<CsvDialect>('export.dialect', 'standard');
  const [busy, setBusy] = useState(false);
  const sum = totals(txs, cats);

  const run = async () => {
    setBusy(true);
    try {
      // älteste zuerst – angenehmer für die Auswertung am PC
      const list = sortTx(txs).reverse();
      const content = format === 'csv' ? toCsv(list, categories, dialect, merchants.name) : toJson(list, categories, merchants.name);
      const name = exportFileName('ausgaben', format);
      const res = await shareOrDownload(content, name, format === 'csv' ? 'text/csv' : 'application/json');
      if (res === 'shared') toast('Datei geteilt');
      if (res === 'downloaded') toast(`${name} gespeichert`);
      if (res !== 'cancelled') onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Exportieren"
      onClose={onClose}
      footer={
        <button class="btn block" disabled={busy || txs.length === 0} onClick={run}>
          <Icon name="share" size={20} /> {txs.length} Buchungen exportieren
        </button>
      }
    >
      <div class="stack">
        <div class="notice">
          <Icon name="info" size={20} />
          <div>
            <div class="bold">{scopeLabel}</div>
            <div class="small muted">
              {txs.length} Buchungen · Ausgaben {formatEur(sum.expense)} · Einnahmen {formatEur(sum.income)}
            </div>
          </div>
        </div>
        <div class="field">
          <span class="label">Format</span>
          <Segmented
            value={format}
            onChange={setFormat}
            options={[
              { value: 'csv', label: 'CSV' },
              { value: 'json', label: 'JSON' }
            ]}
          />
        </div>
        {format === 'csv' && (
          <div class="field">
            <span class="label">CSV-Variante</span>
            <Segmented
              value={dialect}
              onChange={setDialect}
              options={[
                { value: 'standard', label: 'Standard (Python)' },
                { value: 'excel-de', label: 'Excel (deutsch)' }
              ]}
            />
            <span class="small muted">
              {dialect === 'standard'
                ? 'Komma-getrennt, Punkt als Dezimalzeichen – ideal für das Auswertungs-Skript, pandas, LibreOffice.'
                : 'Semikolon-getrennt, Komma als Dezimalzeichen – öffnet sich in deutschem Excel per Doppelklick korrekt.'}
            </span>
          </div>
        )}
        <p class="small muted">
          Auf dem Smartphone öffnet sich das Teilen-Menü (z. B. Mail, Google Drive, Nearby Share). Spalten: id, date, type, merchant, description, category,
          original_amount, original_currency, fx_rate_to_eur, fx_date, fx_source, eur_amount, payment_method, source, account, tags, notes, merchant_group.
        </p>
      </div>
    </Sheet>
  );
}
