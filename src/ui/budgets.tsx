import { useState } from 'preact/hooks';
import { useApp } from './context';
import { db } from '../db/db';
import type { BudgetStatus } from '../domain/stats';
import { formatEur, parseUserAmount, toInputString } from '../domain/money';
import { CatIcon, Sheet } from './components';
import { Icon } from './icons';
import { toast } from './toast';

const LEVEL_COLOR = { ok: 'var(--pos)', warn: 'var(--warn)', over: 'var(--neg)' } as const;

/** Eine Budgetzeile mit Fortschrittsbalken. */
export function BudgetRow({ b, daysLeft }: { b: BudgetStatus; daysLeft?: number }) {
  const rest = b.budget - b.spent;
  return (
    <div class="budget-row">
      <div class="row" style={{ gap: 10 }}>
        <CatIcon cat={b.category} small />
        <div class="grow" style={{ minWidth: 0 }}>
          <div class="row between">
            <span class="bold small ellipsis">{b.category.name}</span>
            <span class="small num">
              <b>{formatEur(b.spent, { compact: b.spent >= 100000 })}</b>
              <span class="muted"> / {formatEur(b.budget, { compact: true })}</span>
            </span>
          </div>
          <div class="bar-track" style={{ height: 8 }}>
            <div class="bar-fill" style={{ width: `${Math.min(100, b.ratio * 100)}%`, background: LEVEL_COLOR[b.level] }} />
          </div>
          <div class="tiny" style={{ marginTop: 3, color: b.level === 'ok' ? 'var(--muted)' : LEVEL_COLOR[b.level] }}>
            {rest >= 0
              ? `Noch ${formatEur(rest)} übrig${daysLeft && daysLeft > 0 ? ` · ${formatEur(Math.floor(rest / daysLeft))}/Tag` : ''}`
              : `${formatEur(-rest)} über Budget`}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Budgets für alle Ausgaben-Kategorien festlegen. */
export function BudgetsSheet({ onClose }: { onClose: () => void }) {
  const { categories } = useApp();
  const cats = categories.filter((c) => c.kind === 'expense' && !c.archived && !c.excluded).sort((a, b) => a.order - b.order);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(cats.map((c) => [c.id, c.budgetMinor ? toInputString(c.budgetMinor, 'EUR') : '']))
  );
  const total = Object.values(values).reduce((s, v) => s + Math.round((parseUserAmount(v) ?? 0) * 100), 0);

  const save = async () => {
    const updates = cats.map((c) => {
      const v = values[c.id]?.trim();
      const n = v ? parseUserAmount(v) : null;
      return { ...c, budgetMinor: n && n > 0 ? Math.round(n * 100) : undefined };
    });
    await db.categories.bulkPut(updates);
    toast('Budgets gespeichert');
    onClose();
  };

  return (
    <Sheet
      full
      title="Monatsbudgets"
      onClose={onClose}
      footer={
        <button class="btn block" onClick={save}>
          <Icon name="check" size={20} /> Speichern
        </button>
      }
    >
      <div class="stack">
        <p class="small muted" style={{ margin: 0 }}>
          Lege fest, wie viel du pro Monat in einer Kategorie ausgeben willst. Leer lassen = kein Budget. Auf der Übersicht siehst du dann, wie viel
          noch übrig ist (ab 80 % gelb, darüber rot).
        </p>
        <div class="notice">
          <Icon name="wallet" size={20} />
          <div>
            <div class="small muted">Summe aller Budgets</div>
            <div class="bold num">{formatEur(total)} / Monat</div>
          </div>
        </div>
        <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          {cats.map((c) => (
            <div key={c.id} class="row" style={{ padding: '8px 12px', gap: 10 }}>
              <CatIcon cat={c} small />
              <label class="grow small bold" for={`b-${c.id}`}>
                {c.name}
              </label>
              <div class="row" style={{ gap: 4 }}>
                <input
                  id={`b-${c.id}`}
                  class="input sm num"
                  style={{ width: 110, textAlign: 'right', background: 'var(--surface)' }}
                  inputMode="decimal"
                  placeholder="—"
                  value={values[c.id]}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    setValues((prev) => ({ ...prev, [c.id]: v }));
                  }}
                />
                <span class="muted small">€</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
