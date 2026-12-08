import { useMemo, useState } from 'preact/hooks';
import { useApp, defaultFilter } from '../context';
import { addMonths, currentMonth, daysInMonthOf, monthLabel } from '../../lib/dates';
import { budgetStatus, byCategory, monthlySeries, sortTx, totals } from '../../domain/stats';
import { BudgetRow, BudgetsSheet } from '../budgets';
import { ReportSheet } from './ReportSheet';
import { formatEur } from '../../domain/money';
import { Icon } from '../icons';
import { Donut, MonthBars } from '../charts';
import { Empty, TxRow } from '../components';
import { ExportSheet } from './ExportSheet';
import { FavoritesCard, FavoritesSheet } from '../favorites';
import { BackupReminder } from '../backupReminder';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Guten Morgen';
  if (h < 18) return 'Hallo';
  return 'Guten Abend';
}

export function HomeScreen() {
  const app = useApp();
  const { txs, cats } = app;
  const [month, setMonth] = useState(currentMonth());
  const [showExport, setShowExport] = useState(false);
  const [showBudgets, setShowBudgets] = useState(false);
  const [showFavs, setShowFavs] = useState(false);
  const [showAllBudgets, setShowAllBudgets] = useState(false);
  const [report, setReport] = useState<{ mode: 'month' | 'year'; month: string } | null>(null);

  const monthTx = useMemo(() => txs.filter((t) => t.date.startsWith(month)), [txs, month]);
  const t = useMemo(() => totals(monthTx, cats), [monthTx, cats]);
  const prev = useMemo(() => {
    const pm = addMonths(month, -1);
    return totals(txs.filter((x) => x.date.startsWith(pm)), cats);
  }, [txs, month, cats]);
  const catSums = useMemo(() => byCategory(monthTx, cats, 'expense'), [monthTx, cats]);
  const series = useMemo(() => monthlySeries(txs, cats, month, 6), [txs, cats, month]);
  const recent = useMemo(() => sortTx(monthTx).slice(0, 6), [monthTx]);

  const budgets = useMemo(() => budgetStatus(monthTx, app.categories), [monthTx, app.categories]);
  const overBudget = budgets.filter((b) => b.level === 'over').length;
  const daysLeft = month === currentMonth() ? daysInMonthOf(month) - new Date().getDate() + 1 : undefined;

  const diff = prev.expense > 0 ? Math.round(((t.expense - prev.expense) / prev.expense) * 100) : null;
  const isCurrent = month === currentMonth();

  const openList = (patch: Partial<ReturnType<typeof defaultFilter>>) => {
    app.setListFilter({ ...defaultFilter(), month, ...patch });
    app.go('list');
  };

  const top = catSums.slice(0, 5);
  const rest = catSums.slice(5).reduce((s, c) => s + c.sum, 0);

  return (
    <>
      <header class="hero">
        <div class="container home">
          <div class="hero-top">
            <div>
              <div class="muted small">{greeting()}</div>
              <div class="hero-title">Deine Finanzen</div>
            </div>
            <div class="month-switch">
              <button aria-label="Vorheriger Monat" onClick={() => setMonth(addMonths(month, -1))}>
                <Icon name="left" size={18} />
              </button>
              <span class="label">{monthLabel(month)}</span>
              <button aria-label="Nächster Monat" disabled={isCurrent} style={{ opacity: isCurrent ? 0.35 : 1 }} onClick={() => setMonth(addMonths(month, 1))}>
                <Icon name="right" size={18} />
              </button>
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <div class="muted small">Ausgaben {isCurrent ? 'diesen Monat' : 'im Monat'}</div>
            <div class="hero-amount num">{formatEur(t.expense)}</div>
            <div class="small muted">
              {diff === null ? (
                'Kein Vergleich zum Vormonat'
              ) : (
                <>
                  {diff > 0 ? '▲' : diff < 0 ? '▼' : '■'} {Math.abs(diff)} % gegenüber {monthLabel(addMonths(month, -1)).split(' ')[0]}
                </>
              )}
            </div>
          </div>

          <div class="hero-stats">
            <div class="hero-stat">
              <div class="label">Einnahmen</div>
              <div class="value num">{formatEur(t.income, { compact: t.income >= 1_000_000 })}</div>
            </div>
            <div class="hero-stat">
              <div class="label">Saldo</div>
              <div class="value num">{formatEur(t.balance, { sign: true, compact: Math.abs(t.balance) >= 1_000_000 })}</div>
            </div>
            <div class="hero-stat">
              <div class="label">Buchungen</div>
              <div class="value num">{t.count}</div>
            </div>
          </div>
        </div>
      </header>

      <main class="container home overlap">
        <section class="card">
          <div class="quick-actions">
            <button class="quick-action" onClick={() => app.openEditor({ kind: 'expense' })}>
              <span class="qa-icon">
                <Icon name="arrowUp" />
              </span>
              Ausgabe
            </button>
            <button class="quick-action" onClick={() => app.openEditor({ kind: 'income' })}>
              <span class="qa-icon" style={{ background: 'var(--pos-soft)', color: 'var(--pos)' }}>
                <Icon name="arrowDown" />
              </span>
              Einnahme
            </button>
            <button class="quick-action" onClick={() => app.go('import')}>
              <span class="qa-icon">
                <Icon name="upload" />
              </span>
              Import
            </button>
            <button class="quick-action" onClick={() => setReport({ mode: 'month', month })}>
              <span class="qa-icon">
                <Icon name="chart" />
              </span>
              Berichte
            </button>
            <button class="quick-action" onClick={() => setShowExport(true)}>
              <span class="qa-icon">
                <Icon name="share" />
              </span>
              Export
            </button>
          </div>
        </section>

        <BackupReminder />
        <FavoritesCard onManage={() => setShowFavs(true)} />

        {app.loaded && txs.length === 0 ? (
          <section class="card">
            <Empty icon="wallet" title="Noch keine Buchungen" text="Erfasse deine erste Ausgabe oder importiere einen Kontoauszug (CSV oder CAMT.053).">
              <div class="row" style={{ justifyContent: 'center', marginTop: 8 }}>
                <button class="btn sm" onClick={() => app.openEditor({ kind: 'expense' })}>
                  <Icon name="plus" size={18} /> Ausgabe erfassen
                </button>
                <button class="btn sm secondary" onClick={() => app.go('import')}>
                  Importieren
                </button>
              </div>
            </Empty>
          </section>
        ) : (
          <div class="home-grid" style={{ marginTop: 14 }}>
            <section class="card">
              <div class="card-title">
                <span>Budgets {isCurrent ? 'diesen Monat' : monthLabel(month).split(' ')[0]}</span>
                <button class="link" onClick={() => setShowBudgets(true)}>
                  {budgets.length ? 'Bearbeiten' : 'Festlegen'}
                </button>
              </div>
              {budgets.length === 0 ? (
                <button class="row small muted" style={{ textAlign: 'left' }} onClick={() => setShowBudgets(true)}>
                  <Icon name="wallet" size={18} /> Lege Monatsbudgets pro Kategorie fest und sieh sofort, wie viel noch übrig ist.
                </button>
              ) : (
                <>
                  {overBudget > 0 && (
                    <div class="notice err small" style={{ marginBottom: 6 }}>
                      <Icon name="alert" size={18} /> {overBudget} {overBudget === 1 ? 'Budget' : 'Budgets'} überschritten
                    </div>
                  )}
                  {budgets.slice(0, showAllBudgets ? undefined : 4).map((b) => (
                    <BudgetRow key={b.category.id} b={b} daysLeft={daysLeft} />
                  ))}
                  {budgets.length > 4 && (
                    <button class="link" onClick={() => setShowAllBudgets(!showAllBudgets)}>
                      {showAllBudgets ? 'Weniger anzeigen' : `Alle ${budgets.length} anzeigen`}
                    </button>
                  )}
                </>
              )}
            </section>

            <section class="card">
              <div class="card-title">
                <span>Ausgaben nach Kategorie</span>
                <button class="link" onClick={() => openList({ kind: 'expense' })}>
                  Details
                </button>
              </div>
              {catSums.length === 0 ? (
                <p class="muted small">Keine Ausgaben in diesem Monat.</p>
              ) : (
                <div class="donut-wrap">
                  <Donut data={catSums} total={t.expense} />
                  <div class="legend">
                    {top.map((c) => (
                      <button key={c.categoryId} class="legend-item" onClick={() => openList({ kind: 'expense', categoryIds: [c.categoryId] })}>
                        <span class="legend-dot" style={{ background: c.category?.color }} />
                        <span class="ellipsis">
                          {c.category?.icon} {c.category?.name ?? 'Unbekannt'}
                        </span>
                        <span class="num bold">{formatEur(c.sum, { compact: true })}</span>
                      </button>
                    ))}
                    {rest > 0 && (
                      <div class="legend-item">
                        <span class="legend-dot" style={{ background: 'var(--faint)' }} />
                        <span class="muted">Weitere</span>
                        <span class="num">{formatEur(rest, { compact: true })}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            <section class="card">
              <div class="card-title">
                <span>
                  Verlauf{' '}
                  <button class="link" style={{ marginLeft: 6 }} onClick={() => setReport({ mode: 'year', month })}>
                    Jahresübersicht
                  </button>
                </span>
                <span class="tiny muted row" style={{ gap: 10 }}>
                  <span class="row" style={{ gap: 4 }}>
                    <span class="legend-dot" style={{ background: 'var(--primary)' }} /> Ausgaben
                  </span>
                  <span class="row" style={{ gap: 4 }}>
                    <span class="legend-dot" style={{ background: 'var(--pos)' }} /> Einnahmen
                  </span>
                </span>
              </div>
              <MonthBars points={series} active={month} onSelect={setMonth} />
              <div class="kpi-grid" style={{ marginTop: 14 }}>
                <div class="kpi">
                  <div class="l">Ø Ausgaben / Monat</div>
                  <div class="v num">{formatEur(Math.round(series.reduce((s, p) => s + p.expense, 0) / series.length), { compact: true })}</div>
                </div>
                <div class="kpi">
                  <div class="l">Größte Kategorie</div>
                  <div class="v ellipsis" style={{ fontSize: 15 }}>
                    {catSums[0] ? `${catSums[0].category?.icon ?? ''} ${catSums[0].category?.name ?? ''}` : '—'}
                  </div>
                </div>
              </div>
            </section>

            <section class="card flush span-2">
              <div class="card-title">
                <span>Letzte Umsätze</span>
                <button class="link" onClick={() => openList({})}>
                  Alle anzeigen
                </button>
              </div>
              {recent.length === 0 ? (
                <p class="muted small" style={{ padding: '0 18px 12px' }}>
                  Keine Umsätze in diesem Monat.
                </p>
              ) : (
                recent.map((tx) => <TxRow key={tx.id} tx={tx} cat={cats.get(tx.categoryId)} showDate onClick={() => app.openEditor({ tx })} />)
              )}
            </section>
          </div>
        )}
      </main>
      {showExport && <ExportSheet txs={txs} scopeLabel="Alle Buchungen" onClose={() => setShowExport(false)} />}
      {showBudgets && <BudgetsSheet onClose={() => setShowBudgets(false)} />}
      {showFavs && <FavoritesSheet onClose={() => setShowFavs(false)} />}
      {report && <ReportSheet initialMode={report.mode} initialMonth={report.month} onClose={() => setReport(null)} />}
    </>
  );
}
