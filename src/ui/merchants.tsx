import { useMemo, useRef, useState } from 'preact/hooks';
import { defaultFilter, useApp } from './context';
import { db } from '../db/db';
import { detachMerchantVariant, mergeMerchantGroups, resetMerchantGroup } from '../db/repo';
import { mergeSuggestions, pairKey, type MerchantGroup } from '../domain/merchants';
import { normalizeText } from '../domain/rules';
import { formatEur } from '../domain/money';
import { Empty, Sheet } from './components';
import { Icon } from './icons';
import { useLive } from './hooks';
import { toast } from './toast';

const IGNORED_KEY = 'merchantIgnored';

function matches(g: MerchantGroup, q: string): boolean {
  if (!q) return true;
  const hay = normalizeText(`${g.name} ${g.variants.map((v) => v.raw).join(' ')}`);
  return q.split(' ').every((w) => hay.includes(w));
}

function sub(g: MerchantGroup): string {
  const parts = [`${g.count} ${g.count === 1 ? 'Buchung' : 'Buchungen'}`];
  if (g.variants.length > 1) parts.push(`${g.variants.length} Schreibweisen`);
  if (g.id.startsWith('a:')) parts.push('eigener Name');
  return parts.join(' · ');
}

/** Übersicht aller Händler mit Vorschlägen zum Zusammenfassen. */
export function MerchantsSheet({ onClose }: { onClose: () => void }) {
  const { merchants } = useApp();
  const ignored = useLive(async () => ((await db.meta.get(IGNORED_KEY))?.value as string[] | undefined) ?? [], [], [] as string[]);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const nq = normalizeText(q);

  const list = useMemo(
    () => merchants.groups.filter((g) => matches(g, nq)).sort((a, b) => b.expense + b.income - (a.expense + a.income) || b.count - a.count),
    [merchants, nq]
  );
  const suggestions = useMemo(() => mergeSuggestions(merchants.groups, ignored).slice(0, 3), [merchants, ignored]);
  const merged = merchants.groups.filter((g) => g.variants.length > 1).length;
  // Nach Umbenennen/Zusammenführen kurz die alte Gruppe zeigen, bis der Index neu berechnet ist
  const lastOpen = useRef<MerchantGroup | undefined>(undefined);
  const found = openId ? merchants.byId.get(openId) : undefined;
  if (found) lastOpen.current = found;
  const open = openId ? (found ?? lastOpen.current) : undefined;

  const ignore = async (a: MerchantGroup, b: MerchantGroup) => {
    await db.meta.put({ key: IGNORED_KEY, value: [...ignored, pairKey(a.id, b.id)] });
  };

  return (
    <Sheet full title="Händler" onClose={onClose}>
      <div class="stack">
        <p class="small muted" style={{ margin: 0 }}>
          Unterschiedliche Schreibweisen desselben Händlers (z. B. „AMZN Mktp ES*2K3“ und „Amazon EU“) werden automatisch zusammengefasst – in der
          Liste, in den Berichten und im Export (Spalte <code>merchant_group</code>). Deine Buchungen selbst bleiben unverändert.
          {merged > 0 && ` Aktuell ${merged} Händler mit mehreren Schreibweisen.`}
        </p>

        {!nq && suggestions.length > 0 && (
          <section class="card" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
            <div class="card-title">Derselbe Händler?</div>
            {suggestions.map(([a, b]) => (
              <div key={pairKey(a.id, b.id)} class="row" style={{ padding: '6px 0', gap: 8 }}>
                <div class="grow small" style={{ minWidth: 0 }}>
                  <div class="bold ellipsis">{a.name}</div>
                  <div class="muted ellipsis">+ {b.name}</div>
                </div>
                <button
                  class="btn sm"
                  onClick={async () => {
                    await mergeMerchantGroups([a, b], a.name);
                    toast(`Zusammengeführt als „${a.name}“`);
                  }}
                >
                  Ja
                </button>
                <button class="btn sm ghost" onClick={() => ignore(a, b)}>
                  Nein
                </button>
              </div>
            ))}
          </section>
        )}

        <input class="input" type="search" placeholder="Händler suchen …" value={q} onInput={(e) => setQ(e.currentTarget.value)} />

        {list.length === 0 ? (
          <Empty icon="store" title={nq ? 'Kein Händler gefunden' : 'Noch keine Händler'} />
        ) : (
          <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
            {list.slice(0, 300).map((g) => (
              <button key={g.id} class="row" style={{ padding: '10px 14px', width: '100%', textAlign: 'left', borderBottom: '1px solid var(--border)' }} onClick={() => setOpenId(g.id)}>
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="bold ellipsis">{g.name}</div>
                  <div class="tiny muted">{sub(g)}</div>
                </div>
                <div class="num small bold">{g.expense ? formatEur(g.expense, { compact: true }) : `+${formatEur(g.income, { compact: true })}`}</div>
                <Icon name="right" size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
      {open && <MerchantGroupSheet group={open} onClose={() => setOpenId(null)} onClosedAll={onClose} onChangeId={setOpenId} />}
    </Sheet>
  );
}

function MerchantGroupSheet({
  group,
  onClose,
  onClosedAll,
  onChangeId
}: {
  group: MerchantGroup;
  onClose: () => void;
  onClosedAll: () => void;
  onChangeId: (id: string) => void;
}) {
  const app = useApp();
  const { merchants } = app;
  const [name, setName] = useState(group.name);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const hasOwn = useLive(async () => (await db.merchantAliases.where('key').anyOf(group.keys).count()) > 0, [group.keys.join('|')], false);
  const nq = normalizeText(q);
  const others = merchants.groups.filter((g) => g.id !== group.id && matches(g, nq)).sort((a, b) => b.count - a.count);

  const rename = async () => {
    const n = name.trim();
    if (!n || n === group.name) return;
    await mergeMerchantGroups([group], n);
    toast('Name gespeichert');
    onChangeId('a:' + normalizeText(n));
  };

  const mergeWith = async (other: MerchantGroup) => {
    const n = name.trim() || group.name;
    if (!confirm(`„${other.name}“ mit „${n}“ zusammenführen?`)) return;
    await mergeMerchantGroups([group, other], n);
    toast(`Zusammengeführt als „${n}“`);
    setPicking(false);
    onChangeId('a:' + normalizeText(n));
  };

  const showTx = () => {
    app.setListFilter({ ...defaultFilter(), period: 'all', q: group.name });
    onClosedAll();
    app.go('list');
  };

  if (picking) {
    return (
      <Sheet full title={`Mit „${group.name}“ zusammenführen`} onClose={() => setPicking(false)}>
        <div class="stack">
          <input class="input" type="search" placeholder="Anderen Händler suchen …" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
          <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
            {others.slice(0, 200).map((g) => (
              <button key={g.id} class="row" style={{ padding: '10px 14px', width: '100%', textAlign: 'left', borderBottom: '1px solid var(--border)' }} onClick={() => mergeWith(g)}>
                <div class="grow" style={{ minWidth: 0 }}>
                  <div class="bold ellipsis">{g.name}</div>
                  <div class="tiny muted">{sub(g)}</div>
                </div>
                <Icon name="merge" size={18} />
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet full title={group.name} onClose={onClose}>
      <div class="stack">
        <div class="kpi-grid">
          <div class="kpi">
            <div class="l">Ausgaben gesamt</div>
            <div class="v num">{formatEur(group.expense)}</div>
          </div>
          <div class="kpi">
            <div class="l">Buchungen</div>
            <div class="v num">{group.count}</div>
          </div>
        </div>

        <div class="field">
          <label for="m-name">Anzeigename</label>
          <div class="row">
            <input id="m-name" class="input grow" value={name} onInput={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} />
            <button class="btn sm" disabled={!name.trim() || name.trim() === group.name} onClick={rename}>
              Speichern
            </button>
          </div>
        </div>

        <div>
          <div class="card-title">Schreibweisen</div>
          <div class="card flush" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
            {group.variants.map((v) => (
              <div key={v.raw} class="row" style={{ padding: '8px 14px', borderBottom: '1px solid var(--border)' }}>
                <div class="grow small ellipsis" style={{ minWidth: 0 }}>
                  {v.raw} <span class="muted">· {v.count}×</span>
                </div>
                {group.variants.length > 1 && (
                  <button
                    class="btn sm ghost"
                    onClick={async () => {
                      await detachMerchantVariant(v.raw);
                      toast(`„${v.raw}“ ist jetzt ein eigener Händler`);
                    }}
                  >
                    Lösen
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <button class="btn secondary" onClick={() => setPicking(true)}>
          <Icon name="merge" size={18} /> Mit anderem Händler zusammenführen
        </button>
        <button class="btn ghost" onClick={showTx}>
          <Icon name="list" size={18} /> Umsätze anzeigen
        </button>
        {hasOwn && (
          <button
            class="btn ghost"
            onClick={async () => {
              await resetMerchantGroup(group);
              toast('Automatische Erkennung wiederhergestellt');
              onClose();
            }}
          >
            <Icon name="undo" size={18} /> Eigene Zuordnung entfernen
          </button>
        )}
      </div>
    </Sheet>
  );
}
