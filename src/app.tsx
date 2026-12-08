import { useEffect, useMemo, useState } from 'preact/hooks';
import { db, requestPersistentStorage } from './db/db';
import type { Kind, Transaction } from './domain/types';
import { catMap, type Filter } from './domain/stats';
import { refreshFallbackRates } from './fx/fx';
import { QUICK_CURRENCIES } from './domain/currencies';
import { Ctx, defaultFilter, type AppCtx, type Tab } from './ui/context';
import { useLive } from './ui/hooks';
import { Icon } from './ui/icons';
import { Toasts } from './ui/toast';
import { HomeScreen } from './ui/screens/HomeScreen';
import { TransactionsScreen } from './ui/screens/TransactionsScreen';
import { ImportScreen } from './ui/screens/ImportScreen';
import { MoreScreen } from './ui/screens/MoreScreen';
import { TransactionEditor } from './ui/screens/TransactionEditor';

export function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [editor, setEditor] = useState<{ tx?: Transaction; kind?: Kind } | null>(null);
  const [listFilter, setListFilter] = useState<Filter>(defaultFilter);

  const txs = useLive(() => db.transactions.toArray(), [], null as Transaction[] | null);
  const categories = useLive(() => db.categories.orderBy('order').toArray(), [], []);
  const rules = useLive(() => db.rules.orderBy('order').toArray(), [], []);
  const cats = useMemo(() => catMap(categories), [categories]);

  // Einmalig beim Start: Speicher dauerhaft anfordern und Fallback-Kurse auffrischen (wenn online)
  useEffect(() => {
    requestPersistentStorage();
    (async () => {
      const used = (await db.transactions.orderBy('currency').uniqueKeys()).map(String);
      await refreshFallbackRates([...QUICK_CURRENCIES, ...used]).catch(() => 0);
    })();
  }, []);

  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  const ctx: AppCtx = {
    txs: txs ?? [],
    loaded: txs !== null,
    categories,
    cats,
    rules,
    openEditor: (opts) => setEditor(opts ?? {}),
    go,
    listFilter,
    setListFilter
  };

  return (
    <Ctx.Provider value={ctx}>
      <div class="app">
        {tab === 'home' && <HomeScreen />}
        {tab === 'list' && <TransactionsScreen />}
        {tab === 'import' && <ImportScreen />}
        {tab === 'more' && <MoreScreen />}
      </div>

      <nav class="tabbar" aria-label="Navigation">
        <div class="tabbar-inner">
          <TabButton tab="home" cur={tab} icon="home" label="Übersicht" onClick={go} />
          <TabButton tab="list" cur={tab} icon="list" label="Umsätze" onClick={go} />
          <button class="fab" aria-label="Neue Ausgabe erfassen" onClick={() => setEditor({ kind: 'expense' })}>
            <Icon name="plus" size={28} stroke={2.4} />
          </button>
          <TabButton tab="import" cur={tab} icon="upload" label="Import" onClick={go} />
          <TabButton tab="more" cur={tab} icon="grid" label="Mehr" onClick={go} />
        </div>
      </nav>

      {editor && <TransactionEditor tx={editor.tx} initialKind={editor.kind} onClose={() => setEditor(null)} />}
      <Toasts />
    </Ctx.Provider>
  );
}

function TabButton(props: { tab: Tab; cur: Tab; icon: 'home' | 'list' | 'upload' | 'grid'; label: string; onClick: (t: Tab) => void }) {
  const active = props.tab === props.cur;
  return (
    <button class={`tab ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => props.onClick(props.tab)}>
      <Icon name={props.icon} size={23} stroke={active ? 2.3 : 1.9} />
      <span>{props.label}</span>
    </button>
  );
}
