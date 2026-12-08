import { useState } from 'preact/hooks';
import { useApp } from './context';
import { db } from '../db/db';
import { bookTemplate, deleteTransaction } from '../db/repo';
import type { Template } from '../domain/types';
import { formatEur, formatMoney, parseUserAmount, toInputString, toMinor } from '../domain/money';
import { CatIcon, Empty, Sheet } from './components';
import { Icon } from './icons';
import { toast } from './toast';

/** Favoriten auf der Übersicht: ein Tipp bucht sofort mit heutigem Datum. */
export function FavoritesCard({ onManage }: { onManage: () => void }) {
  const { templates, cats, openEditor } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  if (templates.length === 0) return null;

  const book = async (tpl: Template) => {
    if (busy) return;
    // ohne festen Betrag: Editor vorbelegt öffnen
    if (tpl.amountMinor <= 0) return openEditor({ template: tpl });
    setBusy(tpl.id);
    try {
      const t = await bookTemplate(tpl);
      toast(`${tpl.name} gebucht · ${formatEur(t.eurMinor)}`, { action: { label: 'Rückgängig', run: () => deleteTransaction(t.id) } });
    } catch {
      // z. B. offline ohne hinterlegten Kurs → im Editor manuell erfassen
      openEditor({ template: tpl });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section class="card" style={{ marginTop: 14 }}>
      <div class="card-title">
        <span>Favoriten</span>
        <button class="link" onClick={onManage}>
          Bearbeiten
        </button>
      </div>
      <div class="fav-grid">
        {templates.map((t) => (
          <button key={t.id} class="fav" disabled={busy === t.id} onClick={() => book(t)}>
            <CatIcon cat={cats.get(t.categoryId)} small />
            <span class="fav-text">
              <span class="ellipsis bold small">{t.name}</span>
              <span class="tiny muted num">{t.amountMinor > 0 ? formatMoney(t.amountMinor, t.currency) : 'Betrag eingeben'}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Favoriten verwalten: umbenennen, Betrag ändern, sortieren, löschen. */
export function FavoritesSheet({ onClose }: { onClose: () => void }) {
  const { templates, cats, openEditor } = useApp();
  const [edit, setEdit] = useState<Template | null>(null);

  const move = async (t: Template, dir: -1 | 1) => {
    const i = templates.findIndex((x) => x.id === t.id);
    const other = templates[i + dir];
    if (!other) return;
    await db.templates.bulkPut([
      { ...t, order: other.order },
      { ...other, order: t.order }
    ]);
  };

  return (
    <Sheet
      full
      title="Favoriten"
      onClose={onClose}
      footer={
        <button
          class="btn block"
          onClick={() => {
            onClose();
            setTimeout(() => openEditor({ kind: 'expense' }), 50);
          }}
        >
          <Icon name="plus" size={20} /> Neue Buchung als Favorit
        </button>
      }
    >
      <div class="stack">
        <p class="small muted" style={{ margin: 0 }}>
          Favoriten erscheinen auf der Übersicht. Ein Tipp bucht sie sofort mit dem heutigen Datum. Neue Favoriten legst du beim Erfassen mit
          „Als Favorit merken“ an. Ohne festen Betrag fragt die App beim Antippen nach dem Betrag.
        </p>
        {templates.length === 0 ? (
          <Empty icon="star" title="Noch keine Favoriten" text="Erfasse eine Buchung und schalte „Als Favorit merken“ ein." />
        ) : (
          <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
            {templates.map((t) => (
              <div key={t.id} class="row" style={{ padding: '8px 12px' }}>
                <button class="row grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setEdit(t)}>
                  <CatIcon cat={cats.get(t.categoryId)} />
                  <div class="grow" style={{ minWidth: 0 }}>
                    <div class="bold ellipsis">{t.name}</div>
                    <div class="tiny muted ellipsis">
                      {t.amountMinor > 0 ? formatMoney(t.amountMinor, t.currency) : 'Betrag beim Antippen'} · {t.paymentMethod}
                      {t.merchant && t.merchant !== t.name ? ` · ${t.merchant}` : ''}
                    </div>
                  </div>
                </button>
                <button class="icon-btn plain" aria-label="Nach oben" onClick={() => move(t, -1)}>
                  <Icon name="arrowUp" size={18} />
                </button>
                <button class="icon-btn plain" aria-label="Nach unten" onClick={() => move(t, 1)}>
                  <Icon name="arrowDown" size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {edit && <FavoriteEditor tpl={edit} onClose={() => setEdit(null)} />}
    </Sheet>
  );
}

function FavoriteEditor({ tpl, onClose }: { tpl: Template; onClose: () => void }) {
  const { categories } = useApp();
  const [t, setT] = useState(tpl);
  const [amount, setAmount] = useState(tpl.amountMinor > 0 ? toInputString(tpl.amountMinor, tpl.currency) : '');
  const parsed = amount.trim() ? parseUserAmount(amount) : 0;
  const valid = !!t.name.trim() && parsed !== null && parsed >= 0;

  const save = async () => {
    if (!valid) return;
    await db.templates.put({ ...t, name: t.name.trim(), amountMinor: parsed ? toMinor(parsed, t.currency) : 0 });
    toast('Favorit gespeichert');
    onClose();
  };
  const remove = async () => {
    await db.templates.delete(tpl.id);
    onClose();
    toast('Favorit gelöscht', { action: { label: 'Rückgängig', run: () => db.templates.put(tpl) } });
  };

  return (
    <Sheet
      title="Favorit bearbeiten"
      onClose={onClose}
      footer={
        <>
          <button class="btn danger" aria-label="Löschen" onClick={remove}>
            <Icon name="trash" size={20} />
          </button>
          <button class="btn grow" disabled={!valid} onClick={save}>
            Speichern
          </button>
        </>
      }
    >
      <div class="stack">
        <div class="field">
          <label for="fv-name">Name</label>
          <input id="fv-name" class="input" value={t.name} onInput={(e) => setT({ ...t, name: e.currentTarget.value })} />
        </div>
        <div class="field">
          <label for="fv-amount">Betrag in {t.currency} (leer = beim Antippen fragen)</label>
          <input id="fv-amount" class="input num" inputMode="decimal" placeholder="—" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
        </div>
        <div class="field">
          <label for="fv-merchant">Händler</label>
          <input id="fv-merchant" class="input" value={t.merchant} onInput={(e) => setT({ ...t, merchant: e.currentTarget.value })} />
        </div>
        <div class="field">
          <label for="fv-cat">Kategorie</label>
          <select id="fv-cat" class="select" value={t.categoryId} onChange={(e) => setT({ ...t, categoryId: e.currentTarget.value })}>
            {categories
              .filter((c) => c.kind === t.kind && (!c.archived || c.id === t.categoryId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
          </select>
        </div>
      </div>
    </Sheet>
  );
}
