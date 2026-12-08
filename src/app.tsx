import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { materializeRecurring } from './db/repo';
import { getLockConfig, type LockConfig } from './lock/lock';
import { LockScreen } from './lock/LockScreen';
import { toast } from './ui/toast';
import { db, requestPersistentStorage } from './db/db';
import type { MerchantAlias, Template, Transaction } from './domain/types';
import { buildMerchantIndex } from './domain/merchants';
import { catMap, type Filter } from './domain/stats';
import { refreshFallbackRates } from './fx/fx';
import { QUICK_CURRENCIES } from './domain/currencies';
import { Ctx, defaultFilter, type AppCtx, type EditorOpts, type Tab } from './ui/context';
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
  const [editor, setEditor] = useState<EditorOpts | null>(null);
  const [listFilter, setListFilter] = useState<Filter>(defaultFilter);

  const txs = useLive(() => db.transactions.toArray(), [], null as Transaction[] | null);
  const categories = useLive(() => db.categories.orderBy('order').toArray(), [], []);
  const rules = useLive(() => db.rules.orderBy('order').toArray(), [], []);
  const cats = useMemo(() => catMap(categories), [categories]);
  const templates = useLive(() => db.templates.orderBy('order').toArray(), [], [] as Template[]);
  const aliases = useLive(() => db.merchantAliases.toArray(), [], [] as MerchantAlias[]);
  const merchants = useMemo(() => buildMerchantIndex(txs ?? [], aliases), [txs, aliases]);

  // ---------- App-Sperre ----------
  // 'checking' = Konfiguration wird gelesen, 'locked' = Sperrbildschirm, 'open' = entsperrt
  const [lockState, setLockState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [lockCfg, setLockCfg] = useState<LockConfig | null>(null);
  const [everUnlocked, setEverUnlocked] = useState(false);
  const hiddenAt = useRef<number | null>(null);
  const cfgRef = useRef<LockConfig | null>(null);
  cfgRef.current = lockCfg;

  useEffect(() => {
    const load = () =>
      getLockConfig().then((cfg) => {
        setLockCfg(cfg);
        setLockState((s) => (s === 'checking' ? (cfg ? 'locked' : 'open') : s));
      });
    load();
    window.addEventListener('lockconfig', load);
    return () => window.removeEventListener('lockconfig', load);
  }, []);

  useEffect(() => {
    if (lockState === 'open') setEverUnlocked(true);
  }, [lockState]);

  // Fällige Serienbuchungen anlegen (nach dem Entsperren und bei jeder Rückkehr in die App)
  const runRecurring = () =>
    materializeRecurring()
      .then((n) => n > 0 && toast(`${n} wiederkehrende ${n === 1 ? 'Buchung' : 'Buchungen'} eingetragen`))
      .catch((e) => console.error(e));

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const cfg = cfgRef.current;
      if (cfg && hiddenAt.current !== null && Date.now() - hiddenAt.current >= cfg.timeoutSec * 1000) setLockState('locked');
      hiddenAt.current = null;
      runRecurring();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Einmalig beim Start: Speicher dauerhaft anfordern, Serien buchen, Fallback-Kurse auffrischen (wenn online)
  useEffect(() => {
    requestPersistentStorage();
    runRecurring();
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
    merchants,
    templates,
    openEditor: (opts) => setEditor(opts ?? {}),
    go,
    listFilter,
    setListFilter,
    lockNow: () => setLockState('locked')
  };

  if (lockState === 'checking') return <div class="app" />;
  // Vor dem ersten Entsperren nichts von den Daten rendern
  if (lockState === 'locked' && !everUnlocked && lockCfg) return <LockScreen cfg={lockCfg} onUnlock={() => setLockState('open')} />;

  return (
    <Ctx.Provider value={ctx}>
      {lockState === 'locked' && lockCfg && <LockScreen cfg={lockCfg} onUnlock={() => setLockState('open')} />}
      <div class="app" aria-hidden={lockState === 'locked'}>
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

      {editor && <TransactionEditor tx={editor.tx} initialKind={editor.kind} template={editor.template} onClose={() => setEditor(null)} />}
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
