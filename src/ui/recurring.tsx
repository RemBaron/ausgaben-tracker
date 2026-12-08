import { useState } from 'preact/hooks';
import { useApp } from './context';
import { db } from '../db/db';
import { deleteRecurring, materializeRecurring } from '../db/repo';
import type { Interval, Recurring } from '../domain/types';
import { INTERVALS, intervalLabel, monthlyEquivalent } from '../domain/recurring';
import { formatEur, formatMoney, parseUserAmount, toInputString, toMinor } from '../domain/money';
import { fmtDate } from '../lib/dates';
import { CatIcon, Empty, Segmented, Sheet, Switch } from './components';
import { Icon } from './icons';
import { useLive } from './hooks';
import { toast, toastError } from './toast';

export function RecurringSheet({ onClose }: { onClose: () => void }) {
  const { cats, openEditor } = useApp();
  const list = useLive(() => db.recurring.toArray(), [], [] as Recurring[]);
  const [edit, setEdit] = useState<Recurring | null>(null);
  const sorted = [...list].sort((a, b) => Number(b.active) - Number(a.active) || a.nextDate.localeCompare(b.nextDate));
  // Näherungswert in EUR (Fremdwährungen mit Kurs der letzten Buchung wäre genauer – hier nur EUR-Serien exakt)
  const fixExpense = list
    .filter((r) => r.active && r.kind === 'expense' && r.currency === 'EUR')
    .reduce((s, r) => s + monthlyEquivalent(r.amountMinor, r.interval), 0);
  const fixIncome = list
    .filter((r) => r.active && r.kind === 'income' && r.currency === 'EUR')
    .reduce((s, r) => s + monthlyEquivalent(r.amountMinor, r.interval), 0);

  return (
    <Sheet
      full
      title="Wiederkehrende Buchungen"
      onClose={onClose}
      footer={
        <button
          class="btn block"
          onClick={() => {
            onClose();
            setTimeout(() => openEditor({ kind: 'expense' }), 50);
          }}
        >
          <Icon name="plus" size={20} /> Neue Buchung mit Wiederholung
        </button>
      }
    >
      {list.length === 0 ? (
        <Empty icon="repeat" title="Noch keine Serien" text="Lege beim Erfassen einer Buchung unter „Wiederholen“ z. B. „Monatlich“ fest – ideal für Miete, Abos, Versicherungen oder Gehalt." />
      ) : (
        <div class="stack">
          <div class="kpi-grid">
            <div class="kpi">
              <div class="l">Fixkosten / Monat</div>
              <div class="v num">{formatEur(Math.round(fixExpense))}</div>
            </div>
            <div class="kpi">
              <div class="l">Feste Einnahmen / Monat</div>
              <div class="v num pos">{formatEur(Math.round(fixIncome))}</div>
            </div>
          </div>
          <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
            {sorted.map((r) => (
              <button key={r.id} class="tx-row" style={{ opacity: r.active ? 1 : 0.5 }} onClick={() => setEdit(r)}>
                <CatIcon cat={cats.get(r.categoryId)} />
                <div class="tx-main">
                  <div class="tx-title ellipsis">{r.merchant || cats.get(r.categoryId)?.name}</div>
                  <div class="tx-sub ellipsis">
                    {intervalLabel(r.interval)} · {r.active ? `nächster Termin ${fmtDate(r.nextDate)}` : 'pausiert'}
                    {r.endDate ? ` · bis ${fmtDate(r.endDate)}` : ''}
                  </div>
                </div>
                <div class={`tx-amount num ${r.kind === 'income' ? 'pos' : ''}`}>
                  {r.kind === 'income' ? '+' : '−'}
                  {formatMoney(r.amountMinor, r.currency)}
                </div>
              </button>
            ))}
          </div>
          <p class="tiny muted" style={{ margin: 0 }}>
            Fällige Termine werden beim Öffnen der App automatisch gebucht. Bereits gebuchte Termine kannst du wie jede andere Buchung bearbeiten oder
            löschen.
          </p>
        </div>
      )}
      {edit && <RecurringEditor rec={edit} onClose={() => setEdit(null)} />}
    </Sheet>
  );
}

function RecurringEditor({ rec, onClose }: { rec: Recurring; onClose: () => void }) {
  const { categories } = useApp();
  const [r, setR] = useState<Recurring>(rec);
  const [amount, setAmount] = useState(toInputString(rec.amountMinor, rec.currency));
  const amountNum = parseUserAmount(amount);
  const valid = !!amountNum && amountNum > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.nextDate);

  const save = async () => {
    if (!valid) return;
    try {
      const anchorDay = r.interval === 'weekly' ? r.anchorDay : Number(r.nextDate.slice(8, 10));
      await db.recurring.put({ ...r, anchorDay, amountMinor: toMinor(amountNum!, r.currency), endDate: r.endDate || undefined, updatedAt: Date.now() });
      const n = await materializeRecurring();
      toast(n ? `Gespeichert · ${n} fällige Termine gebucht` : 'Serie gespeichert');
      onClose();
    } catch (e) {
      toastError(e);
    }
  };

  const remove = async () => {
    if (!confirm('Serie beenden und löschen? Bereits gebuchte Termine bleiben erhalten.')) return;
    await deleteRecurring(rec.id);
    toast('Serie gelöscht');
    onClose();
  };

  return (
    <Sheet
      title="Serie bearbeiten"
      onClose={onClose}
      footer={
        <>
          <button class="btn danger" aria-label="Serie löschen" onClick={remove}>
            <Icon name="trash" size={20} />
          </button>
          <button class="btn grow" disabled={!valid} onClick={save}>
            Speichern
          </button>
        </>
      }
    >
      <div class="stack">
        <div class="row between">
          <div>
            <div class="bold small">Aktiv</div>
            <div class="tiny muted">Pausierte Serien buchen nichts</div>
          </div>
          <Switch on={r.active} onChange={(active) => setR({ ...r, active })} />
        </div>
        <div class="row">
          <div class="field grow">
            <label>Betrag ({r.currency})</label>
            <input class="input num" inputMode="decimal" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
          </div>
          <div class="field" style={{ width: 130 }}>
            <label>Art</label>
            <div class={`input ${r.kind === 'income' ? 'pos' : ''}`} style={{ display: 'flex', alignItems: 'center' }}>
              {r.kind === 'income' ? 'Einnahme' : 'Ausgabe'}
            </div>
          </div>
        </div>
        {r.currency !== 'EUR' && (
          <p class="tiny muted" style={{ margin: 0 }}>
            Wird je Termin mit dem EZB-Kurs des jeweiligen Tages in EUR umgerechnet.
          </p>
        )}
        <div class="field">
          <label>Händler / Bezeichnung</label>
          <input class="input" value={r.merchant} onInput={(e) => setR({ ...r, merchant: e.currentTarget.value })} />
        </div>
        <div class="field">
          <label>Kategorie</label>
          <select class="select" value={r.categoryId} onChange={(e) => setR({ ...r, categoryId: e.currentTarget.value })}>
            {categories
              .filter((c) => c.kind === r.kind && (!c.archived || c.id === r.categoryId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </select>
        </div>
        <div class="field">
          <span class="label">Intervall</span>
          <Segmented value={r.interval} onChange={(interval: Interval) => setR({ ...r, interval })} options={INTERVALS.map((i) => ({ value: i.value, label: i.label.replace('Vierteljährlich', 'Quartal') }))} />
        </div>
        <div class="row">
          <div class="field grow">
            <label>Nächster Termin</label>
            <input class="input" type="date" value={r.nextDate} onInput={(e) => setR({ ...r, nextDate: e.currentTarget.value })} />
          </div>
          <div class="field grow">
            <label>Endet am (optional)</label>
            <input class="input" type="date" value={r.endDate ?? ''} onInput={(e) => setR({ ...r, endDate: e.currentTarget.value || undefined })} />
          </div>
        </div>
        <p class="tiny muted" style={{ margin: 0 }}>
          Gestartet am {fmtDate(r.startDate)}. Der Tag des nächsten Termins bestimmt künftige Termine (z. B. der 31. → in kürzeren Monaten der letzte Tag).
        </p>
      </div>
    </Sheet>
  );
}
