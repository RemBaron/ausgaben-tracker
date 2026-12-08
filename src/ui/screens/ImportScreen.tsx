import { useMemo, useRef, useState } from 'preact/hooks';
import { useApp } from '../context';
import { db } from '../../db/db';
import type { ColumnMapping, DateFormat, ImportProfile, Kind } from '../../domain/types';
import { decodeBytes, parseAmount } from '../../import/parse';
import { DELIMITERS, csvToEntries, detectFormats, emptyMapping, guessMapping, headerSignature, parseCsvText, type ParsedCsv } from '../../import/csv';
import { isCamtXml, parseCamt053 } from '../../import/camt053';
import { buildDrafts, draftStats, type DraftRow, type DraftStatus, type RawEntry } from '../../import/draft';
import { buildHistory } from '../../domain/rules';
import { defaultCategoryFor } from '../../domain/defaults';
import { commitImport, existingImportHashes, undoImport, type CommitResult } from '../../db/repo';
import { formatMoney, parseUserAmount, toInputString, toMinor } from '../../domain/money';
import { fmtDate } from '../../lib/dates';
import { uid } from '../../lib/id';
import { Icon } from '../icons';
import { CatIcon, Segmented, Switch } from '../components';
import { toast, toastError } from '../toast';
import { useStoredState } from '../hooks';

type Step = 'pick' | 'map' | 'preview' | 'done';

interface CsvState {
  text: string;
  parsed: ParsedCsv;
  delimiter: string;
  headerRow: number;
  mapping: ColumnMapping;
  dateFormat: DateFormat;
  decimal: ',' | '.';
  invertSign: boolean;
  splitAmount: boolean;
  profile?: ImportProfile;
}

const STATUS_LABEL: Record<DraftStatus, { label: string; cls: string }> = {
  new: { label: 'Neu', cls: 'green' },
  duplicate: { label: 'Duplikat', cls: 'amber' },
  similar: { label: 'Ähnlich', cls: 'amber' },
  ignored: { label: 'Ignoriert', cls: '' },
  error: { label: 'Fehler', cls: 'red' }
};

export function ImportScreen() {
  const app = useApp();
  const [step, setStep] = useState<Step>('pick');
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState<'csv' | 'camt'>('csv');
  const [account, setAccount] = useStoredState('import.lastAccount', '');
  const [csv, setCsv] = useState<CsvState | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const knownAccounts = useMemo(() => [...new Set(app.txs.map((t) => t.account).filter(Boolean))], [app.txs]);

  const reset = () => {
    setStep('pick');
    setCsv(null);
    setRows([]);
    setResult(null);
    setFileName('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const toPreview = async (entries: RawEntry[], fmt: 'csv' | 'camt', acc: string) => {
    const [existingHashes, manual] = await Promise.all([existingImportHashes(), db.transactions.where('source').equals('manual').toArray()]);
    const drafts = buildDrafts(entries, {
      categories: app.categories,
      rules: app.rules,
      history: buildHistory(app.txs),
      existingHashes,
      manual,
      account: acc
    });
    setRows(drafts);
    setFormat(fmt);
    setStep('preview');
  };

  const onFile = async (file: File) => {
    setBusy(true);
    try {
      const text = decodeBytes(await file.arrayBuffer());
      setFileName(file.name);
      if (isCamtXml(text) || /\.xml$/i.test(file.name)) {
        const entries = parseCamt053(text);
        await toPreview(entries, 'camt', account);
        return;
      }
      const parsed = parseCsvText(text);
      if (parsed.rows.length < 2) throw new Error('Die Datei enthält keine erkennbare Tabelle.');
      setCsv(await initCsv(text, parsed));
      setStep('map');
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const initCsv = async (text: string, parsed: ParsedCsv, delimiter = ''): Promise<CsvState> => {
    const header = parsed.rows[parsed.headerRow] ?? [];
    const profile = await db.importProfiles.where('signature').equals(headerSignature(header)).first();
    if (profile) {
      if (profile.account) setAccount(profile.account);
      return {
        text,
        parsed,
        delimiter,
        headerRow: parsed.headerRow,
        mapping: profile.mapping,
        dateFormat: profile.dateFormat,
        decimal: profile.decimal,
        invertSign: profile.invertSign,
        splitAmount: profile.mapping.amount < 0,
        profile
      };
    }
    const mapping = guessMapping(header);
    const fmt = detectFormats(parsed.rows, parsed.headerRow, mapping);
    return {
      text,
      parsed,
      delimiter,
      headerRow: parsed.headerRow,
      mapping,
      dateFormat: fmt.dateFormat,
      decimal: fmt.decimal,
      invertSign: false,
      splitAmount: mapping.amount < 0 && (mapping.debit >= 0 || mapping.credit >= 0)
    };
  };

  const csvOptions = (c: CsvState) => ({
    headerRow: c.headerRow,
    mapping: c.splitAmount ? { ...c.mapping, amount: -1 } : { ...c.mapping, debit: -1, credit: -1 },
    dateFormat: c.dateFormat,
    decimal: c.decimal,
    invertSign: c.invertSign,
    defaultCurrency: 'EUR'
  });

  const continueFromMap = async () => {
    if (!csv) return;
    setBusy(true);
    try {
      const opts = csvOptions(csv);
      const header = csv.parsed.rows[csv.headerRow] ?? [];
      const profile: ImportProfile = {
        id: csv.profile?.id ?? uid(),
        name: account || fileName,
        signature: headerSignature(header),
        mapping: opts.mapping,
        delimiter: csv.delimiter,
        dateFormat: csv.dateFormat,
        decimal: csv.decimal,
        invertSign: csv.invertSign,
        account,
        updatedAt: Date.now()
      };
      await db.importProfiles.put(profile);
      await toPreview(csvToEntries(csv.parsed.rows, opts), 'csv', account);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    setBusy(true);
    try {
      const res = await commitImport(rows, { fileName, format, account });
      setResult(res);
      setStep('done');
      if (res.fxFallback) toast(`${res.fxFallback} Buchungen mit hinterlegtem Kurs umgerechnet (offline?)`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const stepIdx = { pick: 0, map: 1, preview: 2, done: 3 }[step];

  return (
    <>
      <header class="page-header">
        <div class="container">
          <div class="row between">
            <h1 class="page-title">Import</h1>
            {step !== 'pick' && (
              <button class="btn sm ghost" onClick={reset}>
                Neu starten
              </button>
            )}
          </div>
          <div class="steps" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} class={`st ${i <= stepIdx ? 'on' : ''}`} />
            ))}
          </div>
        </div>
      </header>
      <main class="container">
        {step === 'pick' && (
          <div class="stack">
            <div class="field">
              <label for="acc">Konto / Bank</label>
              <input id="acc" class="input" list="acc-list" placeholder="z. B. BBVA, Trade Republic" value={account} onInput={(e) => setAccount(e.currentTarget.value)} />
              <datalist id="acc-list">
                {[...new Set([...knownAccounts, 'BBVA', 'Trade Republic'])].map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <label
              class={`dropzone ${drag ? 'drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) onFile(f);
              }}
            >
              <div class="em-icon" style={{ width: 60, height: 60, borderRadius: 20, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center' }}>
                <Icon name="upload" size={28} />
              </div>
              <div class="bold">{busy ? 'Datei wird gelesen …' : 'Kontoauszug auswählen'}</div>
              <div class="small muted">CSV (alle Banken) oder CAMT.053 (XML)</div>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,.xml,.tsv,text/csv,text/plain,application/xml,text/xml"
                class="hidden"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  if (f) onFile(f);
                }}
              />
            </label>
            <div class="card">
              <div class="card-title">So geht's</div>
              <ol class="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
                <li>Im Online-Banking bzw. in der Bank-App den Umsatzexport als CSV (oder CAMT.053) herunterladen.</li>
                <li>Datei hier auswählen – Spalten werden automatisch erkannt, du kannst sie anpassen.</li>
                <li>In der Vorschau Kategorien prüfen. Bereits importierte Buchungen werden als Duplikat erkannt.</li>
              </ol>
              <p class="small muted" style={{ marginBottom: 0 }}>
                <b>BBVA:</b> Exportiert oft als Excel (.xlsx) – in Google Sheets/Excel öffnen und als CSV speichern. <b>Trade Republic:</b> Umsätze
                als CSV exportieren; Sparpläne/Wertpapierkäufe landen automatisch in „Sparen & Investieren“ (zählt nicht als Ausgabe).
              </p>
            </div>
          </div>
        )}

        {step === 'map' && csv && (
          <MapStep
            csv={csv}
            setCsv={setCsv}
            account={account}
            setAccount={setAccount}
            reparse={async (delimiter) => {
              const parsed = parseCsvText(csv.text, delimiter);
              setCsv(await initCsv(csv.text, parsed, delimiter));
            }}
            preview={csvToEntries(csv.parsed.rows.slice(0, csv.headerRow + 6), csvOptions(csv))}
            busy={busy}
            onNext={continueFromMap}
          />
        )}

        {step === 'preview' && <PreviewStep rows={rows} setRows={setRows} busy={busy} onImport={doImport} fileName={fileName} />}

        {step === 'done' && result && (
          <div class="card center" style={{ padding: 28 }}>
            <div class="em-icon" style={{ width: 64, height: 64, borderRadius: 22, margin: '0 auto 14px', background: 'var(--pos-soft)', color: 'var(--pos)', display: 'grid', placeItems: 'center' }}>
              <Icon name="check" size={32} />
            </div>
            <h2 style={{ margin: '0 0 6px' }}>{result.count} Buchungen importiert</h2>
            <p class="muted small">
              aus {fileName}
              {account ? ` · ${account}` : ''}
            </p>
            <div class="stack" style={{ marginTop: 18 }}>
              <button class="btn block" onClick={() => app.go('list')}>
                Zu den Umsätzen
              </button>
              <button class="btn block secondary" onClick={reset}>
                Weitere Datei importieren
              </button>
              <button
                class="btn block ghost"
                onClick={async () => {
                  if (!confirm(`Import rückgängig machen? ${result.count} Buchungen werden gelöscht.`)) return;
                  const n = await undoImport(result.batchId);
                  toast(`${n} Buchungen entfernt`);
                  reset();
                }}
              >
                <Icon name="undo" size={18} /> Rückgängig machen
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

// ---------------------------------------------------------------------------

function MapStep(props: {
  csv: CsvState;
  setCsv: (c: CsvState) => void;
  account: string;
  setAccount: (a: string) => void;
  reparse: (delimiter: string) => void;
  preview: RawEntry[];
  busy: boolean;
  onNext: () => void;
}) {
  const { csv, setCsv } = props;
  const header = csv.parsed.rows[csv.headerRow] ?? [];
  const sample = csv.parsed.rows[csv.headerRow + 1] ?? [];
  const set = (patch: Partial<CsvState>) => setCsv({ ...csv, ...patch });
  const setMap = (field: keyof ColumnMapping, idx: number) => set({ mapping: { ...csv.mapping, [field]: idx } });

  const colOptions = [
    <option key={-1} value={-1}>
      — nicht verwenden —
    </option>,
    ...header.map((h, i) => (
      <option key={i} value={i}>
        {h || `Spalte ${i + 1}`}
        {sample[i] ? ` (z. B. ${sample[i].slice(0, 24)})` : ''}
      </option>
    ))
  ];

  const sel = (field: keyof ColumnMapping, label: string, required = false) => (
    <div class="field">
      <label>
        {label}
        {required && ' *'}
      </label>
      <select class="select" value={csv.mapping[field]} onChange={(e) => setMap(field, Number(e.currentTarget.value))}>
        {colOptions}
      </select>
    </div>
  );

  const hasAmount = csv.splitAmount ? csv.mapping.debit >= 0 || csv.mapping.credit >= 0 : csv.mapping.amount >= 0;
  const ok = csv.mapping.date >= 0 && hasAmount;
  const errors = props.preview.filter((p) => p.error).length;

  return (
    <div class="stack">
      {csv.profile && (
        <div class="notice">
          <Icon name="check" size={20} />
          <div class="small">
            Bekanntes Format erkannt (<b>{csv.profile.name}</b>) – Zuordnung übernommen.
          </div>
        </div>
      )}
      <div class="card stack">
        <div class="card-title" style={{ marginBottom: 0 }}>
          Spalten zuordnen
        </div>
        <div class="map-grid">
          <div class="field">
            <label for="acc2">Konto / Bank</label>
            <input id="acc2" class="input" value={props.account} placeholder="z. B. BBVA" onInput={(e) => props.setAccount(e.currentTarget.value)} />
          </div>
          {sel('date', 'Buchungsdatum', true)}
        </div>
        <div class="field">
          <span class="label">Beträge</span>
          <Segmented
            value={csv.splitAmount ? 'split' : 'single'}
            onChange={(v) => set({ splitAmount: v === 'split' })}
            options={[
              { value: 'single', label: 'Eine Spalte (±)' },
              { value: 'split', label: 'Soll / Haben getrennt' }
            ]}
          />
        </div>
        <div class="map-grid">
          {csv.splitAmount ? (
            <>
              {sel('debit', 'Soll / Ausgang')}
              {sel('credit', 'Haben / Eingang')}
            </>
          ) : (
            sel('amount', 'Betrag', true)
          )}
          {sel('merchant', 'Empfänger / Händler')}
          {sel('description', 'Verwendungszweck')}
          {sel('currency', 'Währung (optional)')}
          {sel('category', 'Kategorie (optional)')}
        </div>
      </div>

      <div class="card stack">
        <div class="card-title" style={{ marginBottom: 0 }}>
          Format
        </div>
        <div class="map-grid">
          <div class="field">
            <label>Trennzeichen</label>
            <select class="select" value={csv.delimiter} onChange={(e) => props.reparse(e.currentTarget.value)}>
              {DELIMITERS.map((d) => (
                <option key={d.label} value={d.value}>
                  {d.label}
                  {d.value === '' ? ` (erkannt: ${csv.parsed.delimiter === '\t' ? 'Tab' : csv.parsed.delimiter})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div class="field">
            <label>Kopfzeile ist Zeile</label>
            <input
              class="input"
              type="number"
              min={1}
              max={csv.parsed.rows.length}
              value={csv.headerRow + 1}
              onInput={(e) => {
                const n = Math.max(0, Math.min(csv.parsed.rows.length - 1, Number(e.currentTarget.value) - 1));
                const mapping = guessMapping(csv.parsed.rows[n] ?? []);
                set({ headerRow: n, mapping: mapping ?? emptyMapping(), profile: undefined });
              }}
            />
          </div>
          <div class="field">
            <label>Datumsformat</label>
            <select class="select" value={csv.dateFormat} onChange={(e) => set({ dateFormat: e.currentTarget.value as DateFormat })}>
              <option value="DMY">TT.MM.JJJJ (Europa)</option>
              <option value="MDY">MM/TT/JJJJ (USA)</option>
              <option value="YMD">JJJJ-MM-TT (ISO)</option>
            </select>
          </div>
          <div class="field">
            <label>Dezimaltrennzeichen</label>
            <select class="select" value={csv.decimal} onChange={(e) => set({ decimal: e.currentTarget.value as ',' | '.' })}>
              <option value=",">Komma (1.234,56)</option>
              <option value=".">Punkt (1,234.56)</option>
            </select>
          </div>
        </div>
        <div class="row between">
          <div>
            <div class="bold small">Vorzeichen umkehren</div>
            <div class="tiny muted">Falls Ausgaben in der Datei positiv stehen (z. B. Kreditkarte)</div>
          </div>
          <Switch on={csv.invertSign} onChange={(v) => set({ invertSign: v })} label="Vorzeichen umkehren" />
        </div>
      </div>

      <div class="card flush">
        <div class="card-title">
          <span>Vorschau</span>
          {errors > 0 && <span class="badge red">{errors} nicht lesbar</span>}
        </div>
        {props.preview.length === 0 && <p class="small muted" style={{ padding: '0 18px' }}>Keine Datenzeilen.</p>}
        {props.preview.map((p) => (
          <div key={p.line} class="preview-row">
            <div class="grow">
              <div class="bold ellipsis">{p.merchant || '—'}</div>
              <div class="tiny muted ellipsis">{p.error ? <span class="neg">{p.error}</span> : `${fmtDate(p.date)} · ${p.description || ''}`}</div>
            </div>
            {!p.error && (
              <div class={`num bold ${p.kind === 'income' ? 'pos' : ''}`}>
                {p.kind === 'income' ? '+' : '−'}
                {formatMoney(p.amountMinor, p.currency)}
              </div>
            )}
          </div>
        ))}
      </div>

      <div class="sticky-foot">
        <button class="btn block" disabled={!ok || props.busy} onClick={props.onNext}>
          Weiter zur Prüfung <Icon name="right" size={18} />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PreviewStep(props: { rows: DraftRow[]; setRows: (r: DraftRow[]) => void; busy: boolean; onImport: () => void; fileName: string }) {
  const { categories, cats } = useApp();
  const [filter, setFilter] = useState<'all' | DraftStatus>('all');
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(150);
  const stats = draftStats(props.rows);
  const visible = props.rows.filter((r) => filter === 'all' || r.status === filter);

  const update = (key: number, patch: Partial<DraftRow>) => props.setRows(props.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setAll = (selected: boolean) => props.setRows(props.rows.map((r) => (visible.includes(r) && !r.error ? { ...r, selected } : r)));

  const selectedSum = props.rows.filter((r) => r.selected).length;

  return (
    <div class="stack">
      <div class="kpi-grid">
        <div class="kpi">
          <div class="l">Neu</div>
          <div class="v num pos">{stats.new}</div>
        </div>
        <div class="kpi">
          <div class="l">Duplikate / ähnlich</div>
          <div class="v num" style={{ color: 'var(--warn)' }}>
            {stats.duplicate + stats.similar}
          </div>
        </div>
        <div class="kpi">
          <div class="l">Ignoriert (Regel)</div>
          <div class="v num">{stats.ignored}</div>
        </div>
        <div class="kpi">
          <div class="l">Fehler</div>
          <div class="v num neg">{stats.error}</div>
        </div>
      </div>

      <div class="chips">
        {(['all', 'new', 'duplicate', 'similar', 'ignored', 'error'] as const).map((s) => (
          <button key={s} class={`chip ${filter === s ? 'active' : ''}`} onClick={() => setFilter(s)}>
            {s === 'all' ? `Alle (${stats.total})` : `${STATUS_LABEL[s].label} (${stats[s]})`}
          </button>
        ))}
      </div>
      <div class="row between">
        <span class="small muted">{props.fileName}</span>
        <div class="row">
          <button class="link" onClick={() => setAll(true)}>
            Alle wählen
          </button>
          <span class="faint">·</span>
          <button class="link" onClick={() => setAll(false)}>
            Keine
          </button>
        </div>
      </div>

      <div class="card flush">
        {visible.length === 0 && <p class="small muted" style={{ padding: '6px 18px' }}>Keine Einträge.</p>}
        {visible.slice(0, limit).map((r) => {
          const cat = cats.get(r.categoryId);
          const st = STATUS_LABEL[r.status];
          return (
            <div key={r.key} class={`preview-row ${r.selected ? '' : 'off'}`}>
              <button
                class={`checkbox ${r.selected ? 'on' : ''}`}
                aria-label="Auswählen"
                disabled={!!r.error}
                onClick={() => update(r.key, { selected: !r.selected })}
              >
                {r.selected && <Icon name="check" size={16} stroke={3} />}
              </button>
              <div class="grow" style={{ minWidth: 0 }}>
                <button class="row between" style={{ width: '100%', textAlign: 'left', alignItems: 'flex-start' }} onClick={() => setOpen(open === r.key ? null : r.key)}>
                  <div class="grow" style={{ minWidth: 0 }}>
                    <div class="bold ellipsis">{r.merchant || r.description || '—'}</div>
                    <div class="tiny muted ellipsis">
                      {r.date ? fmtDate(r.date) : '—'}
                      {r.description && r.merchant ? ` · ${r.description}` : ''}
                    </div>
                  </div>
                  <div class={`num bold ${r.kind === 'income' ? 'pos' : ''}`} style={{ whiteSpace: 'nowrap', marginLeft: 8 }}>
                    {r.error ? '' : `${r.kind === 'income' ? '+' : '−'}${formatMoney(r.amountMinor, r.currency)}`}
                  </div>
                </button>
                <div class="row wrap" style={{ marginTop: 6, gap: 6 }}>
                  <span class={`badge ${st.cls}`}>{st.label}</span>
                  {r.note && <span class="tiny muted">{r.note}</span>}
                  {r.error && <span class="tiny neg">{r.error}</span>}
                </div>
                {!r.error && (
                  <div class="row" style={{ marginTop: 8 }}>
                    <CatIcon cat={cat} small />
                    <select class="select sm grow" value={r.categoryId} onChange={(e) => update(r.key, { categoryId: e.currentTarget.value })}>
                      {categories
                        .filter((c) => c.kind === r.kind && (!c.archived || c.id === r.categoryId))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.icon} {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                {open === r.key && !r.error && <RowEditor row={r} onChange={(p) => update(r.key, p)} />}
              </div>
            </div>
          );
        })}
        {visible.length > limit && (
          <button class="btn ghost block" style={{ borderRadius: 0 }} onClick={() => setLimit(limit + 300)}>
            {visible.length - limit} weitere anzeigen
          </button>
        )}
      </div>

      <div class="sticky-foot">
        <button class="btn block" disabled={props.busy || selectedSum === 0} onClick={props.onImport}>
          <Icon name="download" size={20} /> {props.busy ? 'Importiere …' : `${selectedSum} Buchungen importieren`}
        </button>
      </div>
    </div>
  );
}

function RowEditor({ row, onChange }: { row: DraftRow; onChange: (p: Partial<DraftRow>) => void }) {
  const [amount, setAmount] = useState(toInputString(row.amountMinor, row.currency));
  return (
    <div class="stack" style={{ marginTop: 10, padding: 12, background: 'var(--surface-2)', borderRadius: 14 }}>
      <Segmented
        value={row.kind}
        onChange={(kind: Kind) => onChange({ kind, categoryId: defaultCategoryFor(kind) })}
        options={[
          { value: 'expense', label: 'Ausgabe' },
          { value: 'income', label: 'Einnahme' }
        ]}
      />
      <div class="row">
        <div class="field grow">
          <label>Datum</label>
          <input class="input sm" type="date" value={row.date} onInput={(e) => e.currentTarget.value && onChange({ date: e.currentTarget.value })} />
        </div>
        <div class="field grow">
          <label>Betrag ({row.currency})</label>
          <input
            class="input sm num"
            inputMode="decimal"
            value={amount}
            onInput={(e) => {
              setAmount(e.currentTarget.value);
              const n = parseUserAmount(e.currentTarget.value) ?? parseAmount(e.currentTarget.value, ',');
              if (n && n > 0) onChange({ amountMinor: toMinor(n, row.currency) });
            }}
          />
        </div>
      </div>
      <div class="field">
        <label>Empfänger / Händler</label>
        <input class="input sm" value={row.merchant} onInput={(e) => onChange({ merchant: e.currentTarget.value })} />
      </div>
      <div class="field">
        <label>Verwendungszweck</label>
        <input class="input sm" value={row.description} onInput={(e) => onChange({ description: e.currentTarget.value })} />
      </div>
    </div>
  );
}
