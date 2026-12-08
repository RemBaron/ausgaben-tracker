import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../context';
import { db, requestPersistentStorage } from '../../db/db';
import type { Category, Kind, Rule } from '../../domain/types';
import { CatIcon, ListItem, Segmented, Sheet, Switch } from '../components';
import { Icon } from '../icons';
import { useLive } from '../hooks';
import { uid } from '../../lib/id';
import { applyRulesToUncategorized, deleteCategory, undoImport } from '../../db/repo';
import { refreshFallbackRates, setManualFallback } from '../../fx/fx';
import { formatRate, isCurrencyCode, parseUserAmount } from '../../domain/money';
import { QUICK_CURRENCIES, currencyName } from '../../domain/currencies';
import { restoreBackup, runBackup } from '../../export/export';
import { FavoritesSheet } from '../favorites';
import { MerchantsSheet } from '../merchants';
import { toast, toastError } from '../toast';
import { getTheme, setTheme, type Theme } from '../theme';
import { ExportSheet } from './ExportSheet';
import { ReportSheet } from './ReportSheet';
import { BudgetsSheet } from '../budgets';
import { RecurringSheet } from '../recurring';
import { LockSettingsSheet } from '../../lock/LockSettings';
import { defaultCategoryFor } from '../../domain/defaults';

type Page = 'categories' | 'rules' | 'fx' | 'backup' | 'history' | 'about' | 'export' | 'report' | 'budgets' | 'recurring' | 'lock' | 'favorites' | 'merchants' | null;

export function MoreScreen() {
  const { txs, categories, rules, lockNow, templates, merchants } = useApp();
  const [page, setPage] = useState<Page>(null);
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const batches = useLive(() => db.importBatches.count(), [], 0);
  const recurringCount = useLive(() => db.recurring.count(), [], 0);
  const lockOn = useLive(async () => !!(await db.meta.get('lock')), [], false);

  return (
    <>
      <header class="page-header">
        <div class="container">
          <h1 class="page-title">Mehr</h1>
        </div>
      </header>
      <main class="container stack">
        <section class="card flush">
          <ListItem icon="chart" title="Berichte" sub="Monats- und Jahresübersicht" onClick={() => setPage('report')} />
          <div class="divider" />
          <ListItem
            icon="wallet"
            title="Budgets"
            sub={`${categories.filter((c) => (c.budgetMinor ?? 0) > 0 && !c.archived).length} Kategorien mit Monatsbudget`}
            onClick={() => setPage('budgets')}
          />
          <div class="divider" />
          <ListItem icon="repeat" title="Wiederkehrende Buchungen" sub={`${recurringCount} Serien · Miete, Abos, Gehalt`} onClick={() => setPage('recurring')} />
          <div class="divider" />
          <ListItem icon="star" title="Favoriten" sub={`${templates.length} Favoriten · mit einem Tipp buchen`} onClick={() => setPage('favorites')} />
        </section>

        <section class="card flush">
          <ListItem icon="store" title="Händler" sub={`${merchants.groups.length} Händler · Schreibweisen zusammenfassen`} onClick={() => setPage('merchants')} />
          <div class="divider" />
          <ListItem icon="tag" title="Kategorien" sub={`${categories.filter((c) => !c.archived).length} aktiv · anpassbar`} onClick={() => setPage('categories')} />
          <div class="divider" />
          <ListItem icon="sliders" title="Regeln für Auto-Kategorien" sub={`${rules.length} Regeln`} onClick={() => setPage('rules')} />
          <div class="divider" />
          <ListItem icon="euro" title="Wechselkurse" sub="EZB-Kurse & manuelle Fallback-Kurse" onClick={() => setPage('fx')} />
        </section>

        <section class="card flush">
          <ListItem icon="share" title="Exportieren (CSV / JSON)" sub={`${txs.length} Buchungen für die PC-Auswertung`} onClick={() => setPage('export')} />
          <div class="divider" />
          <ListItem icon="database" title="Backup & Wiederherstellen" sub="Vollständige Sicherung aller Daten" onClick={() => setPage('backup')} />
          <div class="divider" />
          <ListItem icon="clock" title="Importverlauf" sub={`${batches} Importe · rückgängig machen`} onClick={() => setPage('history')} />
        </section>

        <section class="card">
          <div class="card-title">Darstellung</div>
          <Segmented
            value={theme}
            onChange={(t) => {
              setTheme(t);
              setThemeState(t);
            }}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' }
            ]}
          />
        </section>

        <section class="card flush">
          <ListItem icon="lock" title="App-Sperre" sub={lockOn ? 'Aktiv · PIN / Fingerabdruck' : 'PIN & Fingerabdruck einrichten'} onClick={() => setPage('lock')} />
          <div class="divider" />
          <ListItem icon="shield" title="Datenschutz & Speicher" sub="Alle Daten bleiben auf diesem Gerät" onClick={() => setPage('about')} />
        </section>
        <p class="center tiny faint">Ausgaben · v0.1 · offline-fähig</p>
      </main>

      {page === 'categories' && <CategoriesPage onClose={() => setPage(null)} />}
      {page === 'rules' && <RulesPage onClose={() => setPage(null)} />}
      {page === 'fx' && <FxPage onClose={() => setPage(null)} />}
      {page === 'backup' && <BackupPage onClose={() => setPage(null)} />}
      {page === 'history' && <HistoryPage onClose={() => setPage(null)} />}
      {page === 'about' && <AboutPage onClose={() => setPage(null)} />}
      {page === 'export' && <ExportSheet txs={txs} scopeLabel="Alle Buchungen" onClose={() => setPage(null)} />}
      {page === 'report' && <ReportSheet initialMode="month" onClose={() => setPage(null)} />}
      {page === 'budgets' && <BudgetsSheet onClose={() => setPage(null)} />}
      {page === 'recurring' && <RecurringSheet onClose={() => setPage(null)} />}
      {page === 'favorites' && <FavoritesSheet onClose={() => setPage(null)} />}
      {page === 'merchants' && <MerchantsSheet onClose={() => setPage(null)} />}
      {page === 'lock' && <LockSettingsSheet onClose={() => setPage(null)} onLockNow={lockNow} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Kategorien

const COLORS = ['#16a34a', '#ea580c', '#2563eb', '#ca8a04', '#0891b2', '#7c3aed', '#db2777', '#dc2626', '#9333ea', '#4f46e5', '#475569', '#0d9488', '#e11d48', '#64748b', '#059669', '#0284c7', '#65a30d', '#d97706'];

function CategoriesPage({ onClose }: { onClose: () => void }) {
  const { categories, txs } = useApp();
  const [kind, setKind] = useState<Kind>('expense');
  const [edit, setEdit] = useState<Category | null>(null);
  const counts = new Map<string, number>();
  for (const t of txs) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  const list = categories.filter((c) => c.kind === kind).sort((a, b) => Number(a.archived) - Number(b.archived) || a.order - b.order);

  const move = async (c: Category, dir: -1 | 1) => {
    const active = list.filter((x) => !x.archived);
    const i = active.findIndex((x) => x.id === c.id);
    const other = active[i + dir];
    if (!other) return;
    await db.categories.bulkPut([
      { ...c, order: other.order },
      { ...other, order: c.order }
    ]);
  };

  return (
    <Sheet
      full
      title="Kategorien"
      onClose={onClose}
      footer={
        <button
          class="btn block"
          onClick={() =>
            setEdit({ id: '', name: '', kind, icon: '🏷️', color: COLORS[list.length % COLORS.length], excluded: false, archived: false, order: (list.at(-1)?.order ?? 0) + 1 })
          }
        >
          <Icon name="plus" size={20} /> Neue Kategorie
        </button>
      }
    >
      <div class="stack">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Ausgaben' },
            { value: 'income', label: 'Einnahmen' }
          ]}
        />
        <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          {list.map((c) => (
            <div key={c.id} class="row" style={{ padding: '8px 12px', opacity: c.archived ? 0.5 : 1 }}>
              <button class="row grow" style={{ textAlign: 'left' }} onClick={() => setEdit(c)}>
                <CatIcon cat={c} />
                <div class="grow">
                  <div class="bold">{c.name}</div>
                  <div class="tiny muted">
                    {counts.get(c.id) ?? 0} Buchungen
                    {c.excluded && ' · zählt nicht in Summen'}
                    {c.archived && ' · archiviert'}
                  </div>
                </div>
              </button>
              {!c.archived && (
                <>
                  <button class="icon-btn plain" aria-label="Nach oben" onClick={() => move(c, -1)}>
                    <Icon name="arrowUp" size={18} />
                  </button>
                  <button class="icon-btn plain" aria-label="Nach unten" onClick={() => move(c, 1)}>
                    <Icon name="arrowDown" size={18} />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      {edit && <CategoryEditor cat={edit} used={counts.get(edit.id) ?? 0} onClose={() => setEdit(null)} />}
    </Sheet>
  );
}

function CategoryEditor({ cat, used, onClose }: { cat: Category; used: number; onClose: () => void }) {
  const [c, setC] = useState<Category>(cat);
  const isNew = !cat.id;
  const isDefault = cat.id === defaultCategoryFor(cat.kind);
  const save = async () => {
    if (!c.name.trim()) return;
    await db.categories.put({ ...c, id: c.id || uid(), name: c.name.trim(), icon: c.icon.trim() || '🏷️' });
    toast('Kategorie gespeichert');
    onClose();
  };
  const remove = async () => {
    if (!confirm(used ? `„${cat.name}“ löschen? ${used} Buchungen wandern nach „Sonstiges“.` : `„${cat.name}“ löschen?`)) return;
    try {
      await deleteCategory(cat.id, cat.kind);
      toast('Kategorie gelöscht');
      onClose();
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <Sheet
      title={isNew ? 'Neue Kategorie' : 'Kategorie bearbeiten'}
      onClose={onClose}
      footer={
        <>
          {!isNew && !isDefault && (
            <button class="btn danger" onClick={remove} aria-label="Löschen">
              <Icon name="trash" size={20} />
            </button>
          )}
          <button class="btn grow" disabled={!c.name.trim()} onClick={save}>
            Speichern
          </button>
        </>
      }
    >
      <div class="stack">
        <div class="row" style={{ gap: 12 }}>
          <CatIcon cat={c} />
          <div class="field" style={{ width: 90 }}>
            <label>Symbol</label>
            <input class="input center" maxLength={4} value={c.icon} onInput={(e) => setC({ ...c, icon: e.currentTarget.value })} />
          </div>
          <div class="field grow">
            <label>Name</label>
            <input class="input" value={c.name} onInput={(e) => setC({ ...c, name: e.currentTarget.value })} />
          </div>
        </div>
        <div class="field">
          <span class="label">Farbe</span>
          <div class="color-row">
            {COLORS.map((col) => (
              <button key={col} class={`color-swatch ${c.color === col ? 'active' : ''}`} style={{ background: col }} aria-label={col} onClick={() => setC({ ...c, color: col })} />
            ))}
          </div>
        </div>
        <div class="row between">
          <div>
            <div class="bold small">Nicht in Summen zählen</div>
            <div class="tiny muted">Für Umbuchungen, Sparpläne, Bargeldabhebungen</div>
          </div>
          <Switch on={c.excluded} onChange={(v) => setC({ ...c, excluded: v })} />
        </div>
        {!isNew && !isDefault && (
          <div class="row between">
            <div>
              <div class="bold small">Archiviert</div>
              <div class="tiny muted">Bei neuen Buchungen ausblenden, alte bleiben erhalten</div>
            </div>
            <Switch on={c.archived} onChange={(v) => setC({ ...c, archived: v })} />
          </div>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Regeln

function RulesPage({ onClose }: { onClose: () => void }) {
  const { rules, categories, cats } = useApp();
  const [pattern, setPattern] = useState('');
  const [target, setTarget] = useState('lebensmittel');
  const sorted = [...rules].sort((a, b) => a.order - b.order);

  const add = async () => {
    if (!pattern.trim()) return;
    const ignore = target === '__ignore';
    const cat = cats.get(target);
    const r: Rule = {
      id: uid(),
      pattern: pattern.trim(),
      action: ignore ? 'ignore' : 'category',
      categoryId: ignore ? undefined : target,
      kind: cat?.kind,
      // neue Regeln haben Vorrang vor den Standardregeln
      order: (sorted[0]?.order ?? 0) - 1
    };
    await db.rules.add(r);
    setPattern('');
    toast('Regel hinzugefügt');
  };

  return (
    <Sheet
      full
      title="Regeln"
      onClose={onClose}
      headerRight={
        <button
          class="btn sm ghost"
          onClick={async () => {
            const n = await applyRulesToUncategorized();
            toast(n ? `${n} Buchungen neu kategorisiert` : 'Keine passenden Buchungen in „Sonstiges“');
          }}
        >
          Anwenden
        </button>
      }
    >
      <div class="stack">
        <p class="small muted" style={{ margin: 0 }}>
          Beim Import und bei der Erfassung wird der Text (Händler + Verwendungszweck) mit den Suchbegriffen verglichen. Mehrere Begriffe mit <b>|</b>{' '}
          trennen. Ein Leerzeichen am Anfang/Ende steht für eine Wortgrenze. Die oberste passende Regel gewinnt. Händler, die du schon einmal kategorisiert
          hast, bekommen automatisch wieder dieselbe Kategorie.
        </p>
        <div class="card stack" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
          <div class="field">
            <label>Wenn Text enthält</label>
            <input class="input" placeholder="z. B. mercadona|lidl" value={pattern} onInput={(e) => setPattern(e.currentTarget.value)} />
          </div>
          <div class="field">
            <label>dann</label>
            <select class="select" value={target} onChange={(e) => setTarget(e.currentTarget.value)}>
              <option value="__ignore">⛔ Beim Import ignorieren</option>
              <optgroup label="Ausgaben">
                {categories
                  .filter((c) => c.kind === 'expense' && !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Einnahmen">
                {categories
                  .filter((c) => c.kind === 'income' && !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>
          <button class="btn" disabled={!pattern.trim()} onClick={add}>
            <Icon name="plus" size={20} /> Regel hinzufügen
          </button>
        </div>
        <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          {sorted.map((r) => {
            const c = r.categoryId ? cats.get(r.categoryId) : undefined;
            return (
              <div key={r.id} class="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
                {r.action === 'ignore' ? <div class="cat-icon sm">⛔</div> : <CatIcon cat={c} small />}
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="small bold" style={{ wordBreak: 'break-word' }}>
                    {r.pattern}
                  </div>
                  <div class="tiny muted">→ {r.action === 'ignore' ? 'ignorieren' : c?.name ?? 'unbekannte Kategorie'}</div>
                </div>
                <button
                  class="icon-btn plain"
                  aria-label="Regel löschen"
                  onClick={async () => {
                    await db.rules.delete(r.id);
                    toast('Regel gelöscht', { action: { label: 'Rückgängig', run: () => db.rules.add(r) } });
                  }}
                >
                  <Icon name="trash" size={18} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Wechselkurse

function FxPage({ onClose }: { onClose: () => void }) {
  const rates = useLive(() => db.fallbackRates.toArray(), [], []);
  const cacheCount = useLive(() => db.fxCache.count(), [], 0);
  const { txs } = useApp();
  const [cur, setCur] = useState('');
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const c = cur.toUpperCase().trim();
    const r = parseUserAmount(rate);
    if (!isCurrencyCode(c) || !r || r <= 0) {
      toast('Bitte gültigen Code und Kurs eingeben', { kind: 'err' });
      return;
    }
    await setManualFallback(c, r);
    setCur('');
    setRate('');
    toast(`Kurs für ${c} gespeichert`);
  };

  const refresh = async () => {
    setBusy(true);
    const used = [...new Set(txs.map((t) => t.currency))];
    const n = await refreshFallbackRates([...QUICK_CURRENCIES, ...used, ...rates.map((r) => r.currency)], true);
    setBusy(false);
    toast(n ? `${n} Kurse aktualisiert` : 'Keine Verbindung oder keine EZB-Kurse verfügbar', { kind: n ? 'info' : 'err' });
  };

  return (
    <Sheet full title="Wechselkurse" onClose={onClose}>
      <div class="stack">
        <p class="small muted" style={{ margin: 0 }}>
          Bei der Erfassung wird automatisch der EZB-Referenzkurs des Buchungstags geladen und <b>mit der Buchung gespeichert</b> – historische Werte
          bleiben stabil. Ohne Internet wird der hier hinterlegte Kurs verwendet. Für Währungen ohne EZB-Kurs (z. B. ARS, VND) trage den Kurs manuell
          ein. Manuelle Kurse werden nie automatisch überschrieben.
        </p>
        <button class="btn secondary" disabled={busy} onClick={refresh}>
          <Icon name="refresh" size={18} /> {busy ? 'Aktualisiere …' : 'Kurse jetzt aktualisieren'}
        </button>
        <div class="card stack" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
          <div class="card-title" style={{ marginBottom: 0 }}>
            Kurs manuell festlegen
          </div>
          <div class="row">
            <input class="input" style={{ width: 100 }} maxLength={3} placeholder="USD" value={cur} onInput={(e) => setCur(e.currentTarget.value.toUpperCase())} />
            <input class="input grow num" inputMode="decimal" placeholder="1 Einheit = … EUR" value={rate} onInput={(e) => setRate(e.currentTarget.value)} />
          </div>
          <button class="btn" onClick={save}>
            Speichern
          </button>
        </div>
        <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          {rates.length === 0 && <p class="small muted" style={{ padding: '6px 16px' }}>Noch keine Kurse hinterlegt – werden beim ersten Online-Start geladen.</p>}
          {[...rates]
            .sort((a, b) => a.currency.localeCompare(b.currency))
            .map((r) => (
              <div key={r.currency} class="row" style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)' }}>
                <div class="grow">
                  <div class="bold">
                    {r.currency} <span class="muted small">{currencyName(r.currency)}</span>
                  </div>
                  <div class="tiny muted">
                    {r.origin === 'manual' ? 'manuell' : 'automatisch (EZB)'} · {new Date(r.updatedAt).toLocaleDateString('de-DE')}
                  </div>
                </div>
                <div class="num bold small">{formatRate(r.rate)} €</div>
                <button
                  class="icon-btn plain"
                  aria-label="Bearbeiten"
                  onClick={() => {
                    setCur(r.currency);
                    setRate(String(r.rate).replace('.', ','));
                  }}
                >
                  <Icon name="edit" size={18} />
                </button>
                {r.origin === 'manual' && (
                  <button class="icon-btn plain" aria-label="Löschen" onClick={() => db.fallbackRates.delete(r.currency)}>
                    <Icon name="trash" size={18} />
                  </button>
                )}
              </div>
            ))}
        </div>
        <p class="tiny muted">{cacheCount} historische Tageskurse zwischengespeichert.</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Backup

function BackupPage({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const backup = async (mode: 'share' | 'download') => {
    setBusy(true);
    try {
      const res = await runBackup(mode);
      if (res === 'shared') toast('Backup geteilt');
      if (res === 'downloaded') toast('Backup im Download-Ordner gespeichert');
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const restore = async (file: File) => {
    if (!confirm('Backup wiederherstellen? ALLE aktuellen Daten auf diesem Gerät werden durch das Backup ersetzt.')) return;
    setBusy(true);
    try {
      const n = await restoreBackup(await file.text());
      toast(`${n} Buchungen wiederhergestellt`);
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const last = useLive(() => db.meta.get('lastBackupAt'), [], undefined);
  return (
    <Sheet title="Backup & Wiederherstellen" onClose={onClose}>
      <div class="stack">
        <div class="notice warn">
          <Icon name="alert" size={20} />
          <div class="small">
            Die Daten liegen nur in diesem Browser. Beim Löschen der App-Daten oder Gerätewechsel sind sie weg – sichere regelmäßig ein Backup
            (z. B. in Google Drive).
            {typeof last?.value === 'number' && <div class="tiny muted">Letztes Backup: {new Date(last.value).toLocaleString('de-DE')}</div>}
          </div>
        </div>
        <button class="btn block" disabled={busy} onClick={() => backup('share')}>
          <Icon name="share" size={20} /> Backup teilen (z. B. Google Drive)
        </button>
        <button class="btn block secondary" disabled={busy} onClick={() => backup('download')}>
          <Icon name="download" size={20} /> Als Datei herunterladen
        </button>
        <label class="btn block ghost">
          <Icon name="upload" size={20} /> Backup wiederherstellen …
          <input
            type="file"
            accept=".json,application/json"
            class="hidden"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) restore(f);
              e.currentTarget.value = '';
            }}
          />
        </label>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Importverlauf

function HistoryPage({ onClose }: { onClose: () => void }) {
  const batches = useLive(() => db.importBatches.orderBy('importedAt').reverse().toArray(), [], []);
  return (
    <Sheet full title="Importverlauf" onClose={onClose}>
      {batches.length === 0 ? (
        <p class="muted small">Noch keine Importe.</p>
      ) : (
        <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          {batches.map((b) => (
            <div key={b.id} class="row" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
              <div class="li-icon" style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                <Icon name="file" size={18} />
              </div>
              <div class="grow" style={{ minWidth: 0 }}>
                <div class="bold ellipsis">{b.fileName}</div>
                <div class="tiny muted">
                  {new Date(b.importedAt).toLocaleString('de-DE')} · {b.count} Buchungen · {b.format.toUpperCase()}
                  {b.account ? ` · ${b.account}` : ''}
                </div>
              </div>
              <button
                class="btn sm danger"
                onClick={async () => {
                  if (!confirm(`Import „${b.fileName}“ rückgängig machen? ${b.count} Buchungen werden gelöscht.`)) return;
                  const n = await undoImport(b.id);
                  toast(`${n} Buchungen entfernt`);
                }}
              >
                Entfernen
              </button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Datenschutz & Speicher

function AboutPage({ onClose }: { onClose: () => void }) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState('');
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    navigator.storage
      ?.estimate?.()
      .then((e) => setUsage(e.usage ? `${(e.usage / 1024 / 1024).toFixed(1)} MB belegt` : ''))
      .catch(() => undefined);
  }, []);
  return (
    <Sheet title="Datenschutz & Speicher" onClose={onClose}>
      <div class="stack small">
        <p style={{ margin: 0 }}>
          Alle Buchungen, Kategorien und Einstellungen werden ausschließlich lokal in der IndexedDB dieses Browsers gespeichert. Es gibt keinen Server und
          kein Konto. Die einzige Netzwerkanfrage ist der Abruf öffentlicher EZB-Wechselkurse (übertragen werden nur Währungscode und Datum).
        </p>
        <div class="row between">
          <div>
            <div class="bold">Dauerhafter Speicher</div>
            <div class="tiny muted">{persisted ? 'Aktiv – der Browser löscht die Daten nicht automatisch.' : 'Nicht aktiv – Daten könnten bei Speichermangel gelöscht werden.'}</div>
          </div>
          {!persisted && (
            <button class="btn sm secondary" onClick={async () => setPersisted(await requestPersistentStorage())}>
              Aktivieren
            </button>
          )}
        </div>
        {usage && <p class="muted tiny" style={{ margin: 0 }}>{usage}</p>}
        <p class="muted tiny" style={{ margin: 0 }}>
          Tipp: Über das Browser-Menü „Zum Startbildschirm hinzufügen / App installieren“ wird die App wie eine native App installiert und erhält
          dauerhaften Speicher.
        </p>
      </div>
    </Sheet>
  );
}
