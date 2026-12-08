import { Fragment } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, defaultFilter } from '../context';
import { applyFilter, groupTx, sortTx, totals, type Filter, type GroupBy } from '../../domain/stats';
import type { Transaction } from '../../domain/types';
import { addMonths, dayLabel, fmtDate, monthLabel } from '../../lib/dates';
import { formatEur, formatMoney, formatRate } from '../../domain/money';
import { Icon } from '../icons';
import { CatIcon, Empty, Segmented, Sheet, TxRow } from '../components';
import { useStoredState } from '../hooks';
import { ExportSheet } from './ExportSheet';
import { currencyName } from '../../domain/currencies';

const GROUPS: { value: GroupBy; label: string }[] = [
  { value: 'day', label: 'Tag' },
  { value: 'month', label: 'Monat' },
  { value: 'category', label: 'Kategorie' },
  { value: 'currency', label: 'Währung' },
  { value: 'source', label: 'Quelle' },
  { value: 'account', label: 'Konto' }
];

type SortKey = 'date' | 'merchant' | 'category' | 'eur' | 'orig';

export function TransactionsScreen() {
  const app = useApp();
  const { txs, cats } = app;
  const f = app.listFilter;
  const setF = (patch: Partial<Filter>) => app.setListFilter({ ...f, ...patch });
  const [groupBy, setGroupBy] = useStoredState<GroupBy>('list.groupBy', 'day');
  const [view, setView] = useStoredState<'list' | 'table'>('list.view', 'list');
  const [showFilter, setShowFilter] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'date', asc: false });

  const filtered = useMemo(() => sortTx(applyFilter(txs, f, cats, app.merchants.name)), [txs, f, cats, app.merchants]);
  const sum = useMemo(() => totals(filtered, cats), [filtered, cats]);

  const labelFor = (by: GroupBy, key: string) => {
    switch (by) {
      case 'day':
        return dayLabel(key);
      case 'month':
        return monthLabel(key);
      case 'category':
        return `${cats.get(key)?.icon ?? ''} ${cats.get(key)?.name ?? 'Unbekannt'}`;
      case 'currency':
        return `${key} · ${currencyName(key)}`;
      case 'source':
        return key === 'manual' ? 'Manuell erfasst' : 'Kontoauszug-Import';
      case 'account':
        return key;
    }
  };
  const groups = useMemo(() => groupTx(filtered, groupBy, cats, labelFor), [filtered, groupBy, cats]);

  const sortedTable = useMemo(() => {
    const dir = sort.asc ? 1 : -1;
    const val = (t: Transaction): string | number => {
      switch (sort.key) {
        case 'date':
          return t.date + String(t.createdAt).padStart(15, '0');
        case 'merchant':
          return (app.merchants.name(t.merchant) || t.description).toLowerCase();
        case 'category':
          return cats.get(t.categoryId)?.name ?? '';
        case 'eur':
          return t.kind === 'expense' ? -t.eurMinor : t.eurMinor;
        case 'orig':
          return t.currency + String(t.amountMinor).padStart(15, '0');
      }
    };
    return [...filtered].sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : 0));
  }, [filtered, sort, cats]);

  const activeFilters = (f.kind !== 'all' ? 1 : 0) + (f.categoryIds.length ? 1 : 0) + (f.currency !== 'all' ? 1 : 0) + (f.source !== 'all' ? 1 : 0) + (f.account !== 'all' ? 1 : 0);

  const periodLabel =
    f.period === 'month' ? monthLabel(f.month) : f.period === 'year' ? `Jahr ${f.year}` : f.period === 'all' ? 'Gesamter Zeitraum' : `${f.from ? fmtDate(f.from) : '…'} – ${f.to ? fmtDate(f.to) : '…'}`;

  const th = (key: SortKey, label: string, cls = '') => (
    <th class={cls} onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : key !== 'date' && key !== 'eur' })}>
      {label} {sort.key === key ? (sort.asc ? '▲' : '▼') : ''}
    </th>
  );

  return (
    <>
      <header class="page-header">
        <div class={`container ${view === 'table' ? 'wide' : ''}`}>
          <div class="row between">
            <h1 class="page-title">Umsätze</h1>
            <div class="row">
              <button class={`icon-btn ${view === 'table' ? 'active' : ''}`} aria-label="Tabellenansicht umschalten" onClick={() => setView(view === 'table' ? 'list' : 'table')}>
                <Icon name="table" size={20} />
              </button>
              <button class="icon-btn" aria-label="Gefilterte Buchungen exportieren" onClick={() => setShowExport(true)}>
                <Icon name="share" size={20} />
              </button>
            </div>
          </div>
          <div class="row">
            <div class="search">
              <Icon name="search" size={18} />
              <input class="input" type="search" placeholder="Suchen: Händler, Notiz, Tag …" value={f.q} onInput={(e) => setF({ q: e.currentTarget.value })} />
            </div>
            <button class={`icon-btn ${activeFilters ? 'active' : ''}`} style={{ width: 46, height: 46 }} aria-label="Filter" onClick={() => setShowFilter(true)}>
              <Icon name="filter" size={20} />
            </button>
          </div>
          <div class="row between" style={{ marginTop: 10 }}>
            <div class="chips">
              {(['month', 'year', 'all'] as const).map((p) => (
                <button key={p} class={`chip ${f.period === p ? 'active' : ''}`} onClick={() => setF({ period: p })}>
                  {p === 'month' ? 'Monat' : p === 'year' ? 'Jahr' : 'Alle'}
                </button>
              ))}
              <button class={`chip ${f.period === 'range' ? 'active' : ''}`} onClick={() => setF({ period: 'range' })}>
                Zeitraum
              </button>
            </div>
          </div>
          {f.period !== 'all' && (
            <div class="row between" style={{ marginTop: 8 }}>
              {f.period === 'range' ? (
                <div class="row grow">
                  <input class="input sm" type="date" value={f.from} onInput={(e) => setF({ from: e.currentTarget.value })} aria-label="Von" />
                  <span class="muted">–</span>
                  <input class="input sm" type="date" value={f.to} onInput={(e) => setF({ to: e.currentTarget.value })} aria-label="Bis" />
                </div>
              ) : (
                <>
                  <button
                    class="icon-btn plain"
                    aria-label="Zurück"
                    onClick={() => (f.period === 'month' ? setF({ month: addMonths(f.month, -1) }) : setF({ year: String(Number(f.year) - 1) }))}
                  >
                    <Icon name="left" />
                  </button>
                  <span class="bold">{periodLabel}</span>
                  <button
                    class="icon-btn plain"
                    aria-label="Weiter"
                    onClick={() => (f.period === 'month' ? setF({ month: addMonths(f.month, 1) }) : setF({ year: String(Number(f.year) + 1) }))}
                  >
                    <Icon name="right" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <main class={`container ${view === 'table' ? 'wide' : ''}`}>
        <div class="summary-strip">
          <div class="s">
            <div class="l">Ausgaben</div>
            <div class="v num">{formatEur(sum.expense, { compact: sum.expense >= 10_000_000 })}</div>
          </div>
          <div class="s">
            <div class="l">Einnahmen</div>
            <div class="v num pos">{formatEur(sum.income, { compact: sum.income >= 10_000_000 })}</div>
          </div>
          <div class="s">
            <div class="l">Saldo</div>
            <div class={`v num ${sum.balance < 0 ? 'neg' : ''}`}>{formatEur(sum.balance, { sign: true, compact: Math.abs(sum.balance) >= 10_000_000 })}</div>
          </div>
        </div>

        {activeFilters > 0 && (
          <div class="chips" style={{ margin: '10px 0' }}>
            {f.kind !== 'all' && (
              <button class="chip" onClick={() => setF({ kind: 'all' })}>
                {f.kind === 'expense' ? 'Ausgaben' : 'Einnahmen'} <span class="x">✕</span>
              </button>
            )}
            {f.categoryIds.map((id) => (
              <button key={id} class="chip" onClick={() => setF({ categoryIds: f.categoryIds.filter((x) => x !== id) })}>
                {cats.get(id)?.icon} {cats.get(id)?.name} <span class="x">✕</span>
              </button>
            ))}
            {f.currency !== 'all' && (
              <button class="chip" onClick={() => setF({ currency: 'all' })}>
                {f.currency} <span class="x">✕</span>
              </button>
            )}
            {f.source !== 'all' && (
              <button class="chip" onClick={() => setF({ source: 'all' })}>
                {f.source === 'manual' ? 'Manuell' : 'Import'} <span class="x">✕</span>
              </button>
            )}
            {f.account !== 'all' && (
              <button class="chip" onClick={() => setF({ account: 'all' })}>
                {f.account} <span class="x">✕</span>
              </button>
            )}
          </div>
        )}

        {view === 'list' && (
          <div class="row between" style={{ marginTop: 10 }}>
            <span class="small muted">{filtered.length} Buchungen</span>
            <label class="row small muted">
              Gruppieren:
              <select class="select sm" style={{ width: 'auto' }} value={groupBy} onChange={(e) => setGroupBy(e.currentTarget.value as GroupBy)}>
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {filtered.length === 0 ? (
          <div class="card" style={{ marginTop: 14 }}>
            <Empty icon="search" title="Keine Buchungen gefunden" text="Passe Zeitraum, Suche oder Filter an.">
              <button class="btn sm secondary" onClick={() => app.setListFilter({ ...defaultFilter(), period: 'all' })}>
                Filter zurücksetzen
              </button>
            </Empty>
          </div>
        ) : view === 'list' ? (
          groups.map((g) => (
            <section key={g.key}>
              <div class="group-head">
                <span>{g.label}</span>
                <span class="num">
                  {g.expense > 0 && `−${formatEur(g.expense)}`}
                  {g.expense > 0 && g.income > 0 && ' · '}
                  {g.income > 0 && <span class="pos">+{formatEur(g.income)}</span>}
                </span>
              </div>
              <div class="card flush">
                {g.items.map((tx, i) => (
                  <Fragment key={tx.id}>
                    {i > 0 && <div class="divider" />}
                    <TxRow tx={tx} cat={cats.get(tx.categoryId)} showDate={groupBy !== 'day'} onClick={() => app.openEditor({ tx })} />
                  </Fragment>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div class="table-wrap" style={{ marginTop: 12, maxHeight: '70dvh' }}>
            <table class="tx-table">
              <thead>
                <tr>
                  {th('date', 'Datum')}
                  {th('merchant', 'Händler')}
                  {th('category', 'Kategorie')}
                  {th('orig', 'Original', 'r')}
                  <th class="r">Kurs</th>
                  {th('eur', 'EUR', 'r')}
                  <th>Zahlungsart</th>
                  <th>Quelle</th>
                  <th>Notiz / Tags</th>
                </tr>
              </thead>
              <tbody>
                {sortedTable.map((t) => {
                  const c = cats.get(t.categoryId);
                  return (
                    <tr key={t.id} onClick={() => app.openEditor({ tx: t })}>
                      <td class="num">{fmtDate(t.date)}</td>
                      <td class="trunc">{app.merchants.name(t.merchant) || t.description}</td>
                      <td>
                        <span class="row" style={{ gap: 6 }}>
                          <CatIcon cat={c} small /> {c?.name}
                        </span>
                      </td>
                      <td class="r num muted">{t.currency !== 'EUR' ? formatMoney(t.amountMinor, t.currency) : ''}</td>
                      <td class="r num muted">{t.currency !== 'EUR' ? formatRate(t.fxRate) : ''}</td>
                      <td class={`r num bold ${t.kind === 'income' ? 'pos' : ''}`} style={c?.excluded ? { textDecoration: 'line-through', color: 'var(--faint)' } : undefined}>
                        {t.kind === 'income' ? '+' : '−'}
                        {formatEur(t.eurMinor)}
                      </td>
                      <td>{t.paymentMethod}</td>
                      <td>
                        <span class={`badge ${t.source === 'manual' ? 'blue' : ''}`}>{t.source === 'manual' ? 'manuell' : t.account || t.source.toUpperCase()}</span>
                      </td>
                      <td class="trunc muted">{[t.notes, t.tags.map((x) => '#' + x).join(' ')].filter(Boolean).join(' · ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {showFilter && <FilterSheet filter={f} onApply={(nf) => app.setListFilter(nf)} onClose={() => setShowFilter(false)} />}
      {showExport && <ExportSheet txs={filtered} scopeLabel={`Gefiltert: ${periodLabel}${activeFilters || f.q ? ' (mit Filtern)' : ''}`} onClose={() => setShowExport(false)} />}
    </>
  );
}

function FilterSheet({ filter, onApply, onClose }: { filter: Filter; onApply: (f: Filter) => void; onClose: () => void }) {
  const { categories, txs } = useApp();
  const [f, setF] = useState<Filter>(filter);
  const currencies = useMemo(() => [...new Set(txs.map((t) => t.currency))].sort(), [txs]);
  const accounts = useMemo(() => [...new Set(txs.map((t) => t.account).filter(Boolean))].sort(), [txs]);
  const visibleCats = categories.filter((c) => !c.archived && (f.kind === 'all' || c.kind === f.kind));
  const toggleCat = (id: string) =>
    setF({ ...f, categoryIds: f.categoryIds.includes(id) ? f.categoryIds.filter((x) => x !== id) : [...f.categoryIds, id] });

  return (
    <Sheet
      title="Filter"
      onClose={onClose}
      footer={
        <>
          <button
            class="btn ghost"
            onClick={() => setF({ ...f, kind: 'all', categoryIds: [], currency: 'all', source: 'all', account: 'all' })}
          >
            Zurücksetzen
          </button>
          <button
            class="btn grow"
            onClick={() => {
              onApply(f);
              onClose();
            }}
          >
            Anwenden
          </button>
        </>
      }
    >
      <div class="stack">
        <div class="field">
          <span class="label">Art</span>
          <Segmented
            value={f.kind}
            onChange={(kind) => setF({ ...f, kind, categoryIds: [] })}
            options={[
              { value: 'all', label: 'Alle' },
              { value: 'expense', label: 'Ausgaben' },
              { value: 'income', label: 'Einnahmen' }
            ]}
          />
        </div>
        <div class="field">
          <span class="label">Quelle</span>
          <Segmented
            value={f.source}
            onChange={(source) => setF({ ...f, source })}
            options={[
              { value: 'all', label: 'Alle' },
              { value: 'manual', label: 'Manuell' },
              { value: 'import', label: 'Kontoauszug' }
            ]}
          />
        </div>
        <div class="field">
          <span class="label">Währung</span>
          <div class="chips wrap">
            <button class={`chip ${f.currency === 'all' ? 'active' : ''}`} onClick={() => setF({ ...f, currency: 'all' })}>
              Alle
            </button>
            {currencies.map((c) => (
              <button key={c} class={`chip ${f.currency === c ? 'active' : ''}`} onClick={() => setF({ ...f, currency: c })}>
                {c}
              </button>
            ))}
          </div>
        </div>
        {accounts.length > 0 && (
          <div class="field">
            <span class="label">Konto</span>
            <div class="chips wrap">
              <button class={`chip ${f.account === 'all' ? 'active' : ''}`} onClick={() => setF({ ...f, account: 'all' })}>
                Alle
              </button>
              {accounts.map((a) => (
                <button key={a} class={`chip ${f.account === a ? 'active' : ''}`} onClick={() => setF({ ...f, account: a })}>
                  {a}
                </button>
              ))}
            </div>
          </div>
        )}
        <div class="field">
          <span class="label">Kategorien {f.categoryIds.length > 0 && `(${f.categoryIds.length})`}</span>
          <div class="cat-grid">
            {visibleCats.map((c) => (
              <button key={c.id} class={`cat-tile ${f.categoryIds.includes(c.id) ? 'active' : ''}`} onClick={() => toggleCat(c.id)}>
                <CatIcon cat={c} small />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
