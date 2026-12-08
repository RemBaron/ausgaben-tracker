import { useMemo, useState } from 'preact/hooks';
import { useApp } from '../context';
import type { Transaction } from '../../domain/types';
import type { MerchantIndex } from '../../domain/merchants';
import { budgetStatus, byCategory, isCounted, monthlySeries, totals, type CatMap } from '../../domain/stats';
import { addMonths, currentMonth, daysInMonthOf, fmtDate, monthLabel, monthShort } from '../../lib/dates';
import { formatEur } from '../../domain/money';
import { CatIcon, Segmented, Sheet } from '../components';
import { Icon } from '../icons';
import { MonthBars } from '../charts';
import { BudgetRow } from '../budgets';

type Mode = 'month' | 'year';

/** Prozentuale Veränderung; bei Ausgaben ist „mehr“ rot, bei Einnahmen grün. */
function Delta({ cur, prev, goodWhenUp = false, label }: { cur: number; prev: number; goodWhenUp?: boolean; label?: string }) {
  if (!prev) return <span class="delta muted">{label ? `kein Wert ${label}` : '—'}</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  const up = pct > 0;
  const cls = pct === 0 ? 'muted' : up !== goodWhenUp ? 'up' : 'down';
  return (
    <span class={`delta ${cls}`}>
      {up ? '▲' : pct < 0 ? '▼' : '■'} {Math.abs(pct)} %{label ? ` ${label}` : ''}
    </span>
  );
}

function savingsRate(income: number, expense: number): string {
  if (!income) return '—';
  return `${Math.round(((income - expense) / income) * 100)} %`;
}

function topMerchants(txs: Transaction[], cats: CatMap, n: number, merchants: MerchantIndex) {
  const m = new Map<string, { name: string; sum: number; count: number }>();
  for (const t of txs) {
    if (t.kind !== 'expense' || !isCounted(t, cats)) continue;
    // zusammengefasste Händler (Mehr → Händler) zählen als einer
    const name = merchants.name(t.merchant) || t.description || '—';
    const key = merchants.groupId(t.merchant) || name.toLowerCase();
    const e = m.get(key) ?? { name, sum: 0, count: 0 };
    e.sum += t.eurMinor;
    e.count++;
    m.set(key, e);
  }
  return [...m.values()].sort((a, b) => b.sum - a.sum).slice(0, n);
}

export function ReportSheet({ initialMode, initialMonth, onClose }: { initialMode: Mode; initialMonth?: string; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [month, setMonth] = useState(initialMonth ?? currentMonth());
  const [year, setYear] = useState(Number((initialMonth ?? currentMonth()).slice(0, 4)));

  const openMonth = (m: string) => {
    setMonth(m);
    setMode('month');
  };

  return (
    <Sheet full title="Berichte" onClose={onClose}>
      <div class="stack">
        <Segmented
          value={mode}
          onChange={(m) => {
            if (m === 'year') setYear(Number(month.slice(0, 4)));
            setMode(m);
          }}
          options={[
            { value: 'month', label: 'Monat' },
            { value: 'year', label: 'Jahr' }
          ]}
        />
        {mode === 'month' ? <MonthReport month={month} setMonth={setMonth} /> : <YearReport year={year} setYear={setYear} openMonth={openMonth} />}
      </div>
    </Sheet>
  );
}

function Switcher({ label, onPrev, onNext, nextDisabled }: { label: string; onPrev: () => void; onNext: () => void; nextDisabled?: boolean }) {
  return (
    <div class="row between">
      <button class="icon-btn plain" aria-label="Zurück" onClick={onPrev}>
        <Icon name="left" />
      </button>
      <span class="bold" style={{ fontSize: 18 }}>
        {label}
      </span>
      <button class="icon-btn plain" aria-label="Weiter" disabled={nextDisabled} style={{ opacity: nextDisabled ? 0.3 : 1 }} onClick={onNext}>
        <Icon name="right" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function MonthReport({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { txs, cats, categories, openEditor, merchants } = useApp();
  const inMonth = (m: string) => txs.filter((t) => t.date.startsWith(m));
  const cur = useMemo(() => inMonth(month), [txs, month]);
  const prevM = addMonths(month, -1);
  const lastY = addMonths(month, -12);
  const prev = useMemo(() => inMonth(prevM), [txs, prevM]);
  const ly = useMemo(() => inMonth(lastY), [txs, lastY]);

  const t = totals(cur, cats);
  const tp = totals(prev, cats);
  const tl = totals(ly, cats);
  const days = daysInMonthOf(month);
  const isCurrent = month === currentMonth();
  const elapsed = isCurrent ? new Date().getDate() : days;

  const catsCur = byCategory(cur, cats, 'expense');
  const prevByCat = new Map(byCategory(prev, cats, 'expense').map((c) => [c.categoryId, c.sum]));
  const incomeCats = byCategory(cur, cats, 'income');
  const budgets = budgetStatus(cur, categories);

  const daily = useMemo(() => {
    const arr = Array.from({ length: days }, () => 0);
    for (const x of cur) if (x.kind === 'expense' && isCounted(x, cats)) arr[Number(x.date.slice(8, 10)) - 1] += x.eurMinor;
    return arr;
  }, [cur, cats, days]);
  const maxDay = Math.max(1, ...daily);
  const biggest = cur.filter((x) => x.kind === 'expense' && isCounted(x, cats)).sort((a, b) => b.eurMinor - a.eurMinor).slice(0, 5);

  return (
    <>
      <Switcher label={monthLabel(month)} onPrev={() => setMonth(prevM)} onNext={() => setMonth(addMonths(month, 1))} nextDisabled={isCurrent} />

      <div class="kpi-grid">
        <div class="kpi">
          <div class="l">Ausgaben</div>
          <div class="v num">{formatEur(t.expense)}</div>
          <Delta cur={t.expense} prev={tp.expense} label="ggü. Vormonat" />
          <div>
            <Delta cur={t.expense} prev={tl.expense} label="ggü. Vorjahr" />
          </div>
        </div>
        <div class="kpi">
          <div class="l">Einnahmen</div>
          <div class="v num pos">{formatEur(t.income)}</div>
          <Delta cur={t.income} prev={tp.income} goodWhenUp label="ggü. Vormonat" />
        </div>
        <div class="kpi">
          <div class="l">Saldo · Sparquote</div>
          <div class={`v num ${t.balance < 0 ? 'neg' : ''}`}>{formatEur(t.balance, { sign: true })}</div>
          <span class="delta muted">Sparquote {savingsRate(t.income, t.expense)}</span>
        </div>
        <div class="kpi">
          <div class="l">Ø pro Tag</div>
          <div class="v num">{formatEur(Math.round(t.expense / Math.max(1, elapsed)))}</div>
          <span class="delta muted">{t.count} Buchungen</span>
        </div>
      </div>

      <section class="card">
        <div class="card-title">Ausgaben pro Tag</div>
        <div class="daybars" role="img" aria-label="Ausgaben pro Tag">
          {daily.map((v, i) => {
            const wd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, i + 1)).getUTCDay();
            return <div key={i} class={`d ${v === 0 ? 'empty' : ''} ${wd === 0 || wd === 6 ? 'we' : ''}`} style={{ height: `${v ? Math.max(4, (v / maxDay) * 100) : 3}%` }} title={`${i + 1}.: ${formatEur(v)}`} />;
          })}
        </div>
        <div class="row between tiny muted" style={{ marginTop: 4 }}>
          <span>1.</span>
          <span>15.</span>
          <span>{days}.</span>
        </div>
      </section>

      {budgets.length > 0 && (
        <section class="card">
          <div class="card-title">Budgets</div>
          {budgets.map((b) => (
            <BudgetRow key={b.category.id} b={b} daysLeft={isCurrent ? days - elapsed + 1 : undefined} />
          ))}
        </section>
      )}

      <section class="card">
        <div class="card-title">Ausgaben nach Kategorie</div>
        {catsCur.length === 0 && <p class="small muted">Keine Ausgaben.</p>}
        {catsCur.map((c) => {
          const share = t.expense ? c.sum / t.expense : 0;
          return (
            <div key={c.categoryId} class="budget-row">
              <div class="row" style={{ gap: 10 }}>
                <CatIcon cat={c.category} small />
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="row between">
                    <span class="bold small ellipsis">{c.category?.name ?? 'Unbekannt'}</span>
                    <span class="small num bold">{formatEur(c.sum)}</span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style={{ width: `${share * 100}%`, background: c.category?.color }} />
                  </div>
                  <div class="row between" style={{ marginTop: 3 }}>
                    <span class="tiny muted">
                      {Math.round(share * 100)} % · {c.count} Buchungen
                    </span>
                    <Delta cur={c.sum} prev={prevByCat.get(c.categoryId) ?? 0} label="ggü. Vormonat" />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {incomeCats.length > 0 && (
        <section class="card">
          <div class="card-title">Einnahmen</div>
          {incomeCats.map((c) => (
            <div key={c.categoryId} class="row between small" style={{ padding: '6px 0' }}>
              <span>
                {c.category?.icon} {c.category?.name}
              </span>
              <span class="num bold pos">+{formatEur(c.sum)}</span>
            </div>
          ))}
        </section>
      )}

      <MerchantCard txs={cur} cats={cats} />

      {biggest.length > 0 && (
        <section class="card">
          <div class="card-title">Größte Einzelausgaben</div>
          {biggest.map((x) => (
            <button key={x.id} class="row between small" style={{ padding: '7px 0', width: '100%', textAlign: 'left' }} onClick={() => openEditor({ tx: x })}>
              <span class="ellipsis">
                {cats.get(x.categoryId)?.icon} {merchants.name(x.merchant) || x.description} <span class="muted">· {fmtDate(x.date)}</span>
              </span>
              <span class="num bold">{formatEur(x.eurMinor)}</span>
            </button>
          ))}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

function YearReport({ year, setYear, openMonth }: { year: number; setYear: (y: number) => void; openMonth: (m: string) => void }) {
  const { txs, cats } = useApp();
  const y = String(year);
  const cur = useMemo(() => txs.filter((t) => t.date.startsWith(y)), [txs, y]);
  const prev = useMemo(() => txs.filter((t) => t.date.startsWith(String(year - 1))), [txs, year]);
  const t = totals(cur, cats);
  const tp = totals(prev, cats);
  const series = useMemo(() => monthlySeries(txs, cats, `${y}-12`, 12), [txs, cats, y]);
  const isCurrentYear = y === currentMonth().slice(0, 4);
  const monthsElapsed = isCurrentYear ? Number(currentMonth().slice(5, 7)) : 12;
  const maxMonth = series.reduce((a, b) => (b.expense > a.expense ? b : a), series[0]);
  const catsCur = byCategory(cur, cats, 'expense');
  const prevByCat = new Map(byCategory(prev, cats, 'expense').map((c) => [c.categoryId, c.sum]));

  // Vorjahr bis zum gleichen Monat (fairer Vergleich im laufenden Jahr)
  const prevSameRange = isCurrentYear ? totals(prev.filter((x) => Number(x.date.slice(5, 7)) <= monthsElapsed), cats) : tp;

  return (
    <>
      <Switcher label={`Jahr ${year}`} onPrev={() => setYear(year - 1)} onNext={() => setYear(year + 1)} nextDisabled={isCurrentYear} />

      <div class="kpi-grid">
        <div class="kpi">
          <div class="l">Ausgaben</div>
          <div class="v num">{formatEur(t.expense)}</div>
          <Delta cur={t.expense} prev={prevSameRange.expense} label={isCurrentYear ? 'ggü. Vorjahr (gleicher Zeitraum)' : 'ggü. Vorjahr'} />
        </div>
        <div class="kpi">
          <div class="l">Einnahmen</div>
          <div class="v num pos">{formatEur(t.income)}</div>
          <Delta cur={t.income} prev={prevSameRange.income} goodWhenUp label="ggü. Vorjahr" />
        </div>
        <div class="kpi">
          <div class="l">Saldo · Sparquote</div>
          <div class={`v num ${t.balance < 0 ? 'neg' : ''}`}>{formatEur(t.balance, { sign: true })}</div>
          <span class="delta muted">Sparquote {savingsRate(t.income, t.expense)}</span>
        </div>
        <div class="kpi">
          <div class="l">Ø Ausgaben / Monat</div>
          <div class="v num">{formatEur(Math.round(t.expense / monthsElapsed))}</div>
          <span class="delta muted">
            Höchster: {maxMonth && maxMonth.expense ? `${monthShort(maxMonth.month)} (${formatEur(maxMonth.expense, { compact: true })})` : '—'}
          </span>
        </div>
      </div>

      <section class="card">
        <div class="card-title">
          <span>Monate</span>
          <span class="tiny muted">Tippen für Details</span>
        </div>
        <MonthBars points={series} active="" onSelect={openMonth} />
      </section>

      <section class="card flush">
        <div class="card-title">Monatsübersicht</div>
        <div style={{ overflowX: 'auto', padding: '0 12px 8px' }}>
          <table class="report-table num">
            <thead>
              <tr>
                <th>Monat</th>
                <th>Ausgaben</th>
                <th>Einnahmen</th>
                <th>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {series.map((p) => {
                const future = isCurrentYear && p.month > currentMonth();
                if (future) return null;
                const bal = p.income - p.expense;
                return (
                  <tr key={p.month} onClick={() => openMonth(p.month)}>
                    <td>{monthLabel(p.month).split(' ')[0]}</td>
                    <td>{p.expense ? formatEur(p.expense) : '—'}</td>
                    <td class="pos">{p.income ? formatEur(p.income) : '—'}</td>
                    <td class={bal < 0 ? 'neg' : ''}>{p.expense || p.income ? formatEur(bal, { sign: true }) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>Summe</td>
                <td>{formatEur(t.expense)}</td>
                <td class="pos">{formatEur(t.income)}</td>
                <td class={t.balance < 0 ? 'neg' : ''}>{formatEur(t.balance, { sign: true })}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-title">Kategorien im Jahr</div>
        {catsCur.length === 0 && <p class="small muted">Keine Ausgaben.</p>}
        {catsCur.map((c) => {
          const share = t.expense ? c.sum / t.expense : 0;
          return (
            <div key={c.categoryId} class="budget-row">
              <div class="row" style={{ gap: 10 }}>
                <CatIcon cat={c.category} small />
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="row between">
                    <span class="bold small ellipsis">{c.category?.name ?? 'Unbekannt'}</span>
                    <span class="small num bold">{formatEur(c.sum)}</span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style={{ width: `${share * 100}%`, background: c.category?.color }} />
                  </div>
                  <div class="row between" style={{ marginTop: 3 }}>
                    <span class="tiny muted">
                      {Math.round(share * 100)} % · Ø {formatEur(Math.round(c.sum / monthsElapsed))}/Monat
                    </span>
                    {!isCurrentYear && <Delta cur={c.sum} prev={prevByCat.get(c.categoryId) ?? 0} label="ggü. Vorjahr" />}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      <MerchantCard txs={cur} cats={cats} n={10} />
    </>
  );
}

function MerchantCard({ txs, cats, n = 5 }: { txs: Transaction[]; cats: CatMap; n?: number }) {
  const { merchants } = useApp();
  const list = topMerchants(txs, cats, n, merchants);
  if (!list.length) return null;
  return (
    <section class="card">
      <div class="card-title">Top-Händler</div>
      {list.map((m, i) => (
        <div key={m.name} class="row between small" style={{ padding: '6px 0' }}>
          <span class="ellipsis">
            <span class="muted">{i + 1}.</span> {m.name} <span class="muted">· {m.count}×</span>
          </span>
          <span class="num bold">{formatEur(m.sum)}</span>
        </div>
      ))}
    </section>
  );
}
