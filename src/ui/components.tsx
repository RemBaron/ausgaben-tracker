import type { ComponentChildren } from 'preact';
import { useBackButton } from './hooks';
import { useApp } from './context';
import { Icon, type IconName } from './icons';
import type { Category, Transaction } from '../domain/types';
import { formatEur, formatMoney } from '../domain/money';

// ---------- Bottom Sheet ----------

export function Sheet(props: {
  title: ComponentChildren;
  onClose: () => void;
  children: ComponentChildren;
  footer?: ComponentChildren;
  full?: boolean;
  headerRight?: ComponentChildren;
}) {
  useBackButton(props.onClose);
  return (
    <div class="overlay" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class={`sheet ${props.full ? 'full' : ''}`} role="dialog" aria-modal="true">
        <div class="sheet-grip" />
        <div class="sheet-head">
          <div class="sheet-title">{props.title}</div>
          <div class="row">
            {props.headerRight}
            <button class="icon-btn plain" onClick={props.onClose} aria-label="Schließen">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <div class="sheet-body">{props.children}</div>
        {props.footer && <div class="sheet-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

// ---------- Segmented Control ----------

export function Segmented<T extends string>(props: {
  value: T;
  options: { value: T; label: string; cls?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div class="segmented" role="tablist">
      {props.options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={props.value === o.value}
          class={`${props.value === o.value ? 'active' : ''} ${o.cls ?? ''}`}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button class={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
  );
}

// ---------- Kategorie-Icon ----------

export function CatIcon({ cat, small }: { cat?: Category; small?: boolean }) {
  const color = cat?.color ?? '#94a3b8';
  return (
    <div class={`cat-icon ${small ? 'sm' : ''}`} style={{ background: `${color}22`, color }}>
      <span>{cat?.icon ?? '❔'}</span>
    </div>
  );
}

// ---------- Buchungszeile ----------

export function TxRow({ tx, cat, onClick, showDate }: { tx: Transaction; cat?: Category; onClick: () => void; showDate?: boolean }) {
  const { merchants } = useApp();
  const isIncome = tx.kind === 'income';
  const foreign = tx.currency !== 'EUR';
  const sub = [cat?.name ?? 'Ohne Kategorie', showDate ? tx.date.split('-').reverse().join('.') : null, tx.source !== 'manual' ? tx.account || 'Import' : tx.paymentMethod]
    .filter(Boolean)
    .join(' · ');
  return (
    <button class="tx-row" onClick={onClick}>
      <CatIcon cat={cat} />
      <div class="tx-main">
        <div class="tx-title ellipsis">{merchants.name(tx.merchant) || tx.description || '—'}</div>
        <div class="tx-sub ellipsis">{sub}</div>
      </div>
      <div class={`tx-amount num ${isIncome ? 'pos' : ''} ${cat?.excluded ? 'excluded' : ''}`}>
        {isIncome ? '+' : '−'}
        {formatEur(tx.eurMinor)}
        {foreign && <div class="orig">{formatMoney(tx.amountMinor, tx.currency)}</div>}
      </div>
    </button>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <div class="em-icon">
        <Icon name={icon} size={28} />
      </div>
      <h3>{title}</h3>
      {text && <p class="small">{text}</p>}
      {children}
    </div>
  );
}

export function ListItem(props: { icon: IconName; title: string; sub?: string; onClick: () => void; right?: ComponentChildren }) {
  return (
    <button class="list-item" onClick={props.onClick}>
      <div class="li-icon">
        <Icon name={props.icon} size={20} />
      </div>
      <div class="grow">
        <div class="bold">{props.title}</div>
        {props.sub && <div class="small muted">{props.sub}</div>}
      </div>
      {props.right ?? (
        <span class="chev">
          <Icon name="right" size={18} />
        </span>
      )}
    </button>
  );
}
