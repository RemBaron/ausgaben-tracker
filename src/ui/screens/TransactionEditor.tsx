import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FxSource, Interval, Kind, Template, Transaction } from '../../domain/types';
import { INTERVALS, intervalLabel } from '../../domain/recurring';
import { createRecurringFrom, createTemplateFrom, materializeRecurring } from '../../db/repo';
import { db } from '../../db/db';
import { PAYMENT_METHODS } from '../../domain/types';
import { useApp } from '../context';
import { Segmented, Sheet, CatIcon, Switch } from '../components';
import { Icon } from '../icons';
import { todayISO, fmtDate } from '../../lib/dates';
import { uid } from '../../lib/id';
import { formatEur, formatRate, isCurrencyCode, parseUserAmount, toEurMinor, toInputString, toMinor, formatMoney } from '../../domain/money';
import { QUICK_CURRENCIES, allCurrencyCodes, currencyName } from '../../domain/currencies';
import { getRate, fxSourceLabel } from '../../fx/fx';
import { buildHistory, suggestCategory } from '../../domain/rules';
import { defaultCategoryFor } from '../../domain/defaults';
import { deleteTransaction, saveTransaction } from '../../db/repo';
import { toast, toastError } from '../toast';
import { useLive, useStoredState } from '../hooks';

interface FxState {
  rate: number;
  rateDate: string;
  source: FxSource;
}

export function TransactionEditor({ tx, initialKind, template, onClose }: { tx?: Transaction; initialKind?: Kind; template?: Template; onClose: () => void }) {
  const app = useApp();
  const isNew = !tx;
  const [lastCurrency, setLastCurrency] = useStoredState('editor.lastCurrency', 'EUR');
  const [lastPayment, setLastPayment] = useStoredState('editor.lastPayment', 'Karte');

  // Vorbelegung: bestehende Buchung, sonst Favorit, sonst zuletzt verwendete Werte
  const src = tx ?? template;
  const [kind, setKind] = useState<Kind>(src?.kind ?? initialKind ?? 'expense');
  const [amountStr, setAmountStr] = useState(src && src.amountMinor > 0 ? toInputString(src.amountMinor, src.currency) : '');
  const [currency, setCurrency] = useState(src?.currency ?? lastCurrency);
  const [date, setDate] = useState(tx?.date ?? todayISO());
  const [merchant, setMerchant] = useState(src?.merchant ?? '');
  const [description, setDescription] = useState(src?.description ?? '');
  const [categoryId, setCategoryId] = useState(src?.categoryId ?? '');
  const [catTouched, setCatTouched] = useState(!!src);
  const [payment, setPayment] = useState(src?.paymentMethod ?? lastPayment);
  const [notes, setNotes] = useState(tx?.notes ?? '');
  const [tagsStr, setTagsStr] = useState(src?.tags.join(', ') ?? '');
  const [fav, setFav] = useState(false);
  const [favName, setFavName] = useState('');
  const [showMore, setShowMore] = useState(!!(tx && (tx.notes || tx.tags.length || tx.description)));
  const [otherCur, setOtherCur] = useState(false);
  const [repeat, setRepeat] = useState<Interval | 'none'>('none');
  const series = useLive(() => (tx?.recurringId ? db.recurring.get(tx.recurringId) : undefined), [tx?.recurringId], undefined);

  const [fx, setFx] = useState<FxState | null>(tx ? { rate: tx.fxRate, rateDate: tx.fxDate, source: tx.fxSource } : null);
  const [fxLoading, setFxLoading] = useState(false);
  const [fxError, setFxError] = useState('');
  const [manualRate, setManualRate] = useState<string | null>(tx?.fxSource === 'manual' ? String(tx.fxRate).replace('.', ',') : null);
  const amountRef = useRef<HTMLInputElement>(null);

  const history = useMemo(() => buildHistory(app.txs), [app.txs]);
  const merchants = useMemo(() => [...new Set(app.txs.filter((t) => t.source === 'manual').map((t) => t.merchant).filter(Boolean))].slice(0, 200), [app.txs]);
  const catsForKind = app.categories.filter((c) => c.kind === kind && (!c.archived || c.id === categoryId));

  useEffect(() => {
    if (isNew) setTimeout(() => amountRef.current?.focus(), 250);
  }, []);

  // Kategorie automatisch vorschlagen, solange der Nutzer nicht selbst gewählt hat
  useEffect(() => {
    if (catTouched) return;
    const s = suggestCategory(app.rules, history, kind, merchant, '', defaultCategoryFor(kind));
    setCategoryId(s.categoryId);
  }, [merchant, kind, app.rules, history, catTouched]);

  // Wechselkurs laden, wenn Währung oder Datum sich ändert (bei bestehender Buchung nur bei Änderung)
  const initial = useRef({ currency: tx?.currency, date: tx?.date });
  useEffect(() => {
    if (currency === 'EUR') {
      setFx({ rate: 1, rateDate: date, source: 'identity' });
      setFxError('');
      return;
    }
    if (!isCurrencyCode(currency)) return;
    if (tx && initial.current.currency === currency && initial.current.date === date) return;
    let cancelled = false;
    setFxLoading(true);
    setFxError('');
    getRate(currency, date)
      .then((r) => !cancelled && setFx(r))
      .catch((e: Error) => {
        if (cancelled) return;
        setFx(null);
        setFxError(e.message);
        setManualRate((m) => m ?? '');
      })
      .finally(() => !cancelled && setFxLoading(false));
    return () => {
      cancelled = true;
    };
  }, [currency, date]);

  const amount = parseUserAmount(amountStr);
  const manualRateNum = manualRate !== null ? parseUserAmount(manualRate) : null;
  const effRate: FxState | null =
    currency === 'EUR'
      ? { rate: 1, rateDate: date, source: 'identity' }
      : manualRate !== null && manualRateNum && manualRateNum > 0
        ? { rate: manualRateNum, rateDate: date, source: 'manual' }
        : fx;
  const amountMinor = amount !== null && isCurrencyCode(currency) ? toMinor(amount, currency) : 0;
  const eurMinor = effRate && amountMinor > 0 ? toEurMinor(amountMinor, currency, effRate.rate) : null;
  const valid = amountMinor > 0 && !!effRate && !!categoryId && /^\d{4}-\d{2}-\d{2}$/.test(date);

  /** Felder aus einem Favoriten übernehmen (Datum bleibt) */
  const applyTemplate = (t: Template) => {
    setKind(t.kind);
    setAmountStr(t.amountMinor > 0 ? toInputString(t.amountMinor, t.currency) : '');
    setCurrency(t.currency);
    setManualRate(null);
    setMerchant(t.merchant);
    setDescription(t.description);
    setCategoryId(t.categoryId);
    setCatTouched(true);
    setPayment(t.paymentMethod);
    setTagsStr(t.tags.join(', '));
    if (t.amountMinor <= 0) setTimeout(() => amountRef.current?.focus(), 50);
  };
  const favs = isNew && !template ? app.templates.filter((t) => t.kind === kind) : [];
  const displayName = merchant.trim() ? app.merchants.name(merchant) : '';

  const switchKind = (k: Kind) => {
    setKind(k);
    if (!catTouched || app.cats.get(categoryId)?.kind !== k) {
      setCatTouched(false);
      setCategoryId('');
    }
  };

  const save = async () => {
    if (!valid || !effRate || eurMinor === null) return;
    const now = Date.now();
    const t: Transaction = {
      id: tx?.id ?? uid(),
      kind,
      date,
      merchant: merchant.trim(),
      description: description.trim(),
      categoryId,
      amountMinor,
      currency,
      fxRate: effRate.rate,
      fxDate: effRate.rateDate,
      fxSource: effRate.source,
      eurMinor,
      paymentMethod: payment,
      notes: notes.trim(),
      tags: tagsStr
        .split(/[,;#]/)
        .map((s) => s.trim())
        .filter(Boolean),
      source: tx?.source ?? 'manual',
      account: tx?.account ?? '',
      importHash: tx?.importHash,
      importBatchId: tx?.importBatchId,
      createdAt: tx?.createdAt ?? now,
      updatedAt: now
    };
    try {
      await saveTransaction(t);
      if (isNew && repeat !== 'none') {
        await createRecurringFrom(t, repeat);
        const n = await materializeRecurring();
        if (n > 0) toast(`${n} vergangene Termine der Serie nachgetragen`);
      }
      if (fav) {
        await createTemplateFrom(t, favName || t.merchant || app.cats.get(t.categoryId)?.name || 'Favorit');
        toast('Als Favorit gemerkt');
      }
      if (isNew) {
        setLastCurrency(currency);
        setLastPayment(payment);
      }
      toast(isNew ? `${kind === 'expense' ? 'Ausgabe' : 'Einnahme'} gespeichert · ${formatEur(eurMinor)}` : 'Änderungen gespeichert');
      onClose();
    } catch (e) {
      toastError(e);
    }
  };

  const remove = async () => {
    if (!tx) return;
    if (!confirm('Diese Buchung wirklich löschen?')) return;
    const copy = { ...tx };
    await deleteTransaction(tx.id);
    onClose();
    toast('Buchung gelöscht', { action: { label: 'Rückgängig', run: () => saveTransaction(copy) } });
  };

  const currencyChips = [...new Set([...QUICK_CURRENCIES, ...(QUICK_CURRENCIES.includes(currency) ? [] : [currency])])];

  return (
    <Sheet
      full
      title={isNew ? 'Neue Buchung' : 'Buchung bearbeiten'}
      onClose={onClose}
      headerRight={
        !isNew && (
          <button class="icon-btn plain" aria-label="Löschen" onClick={remove} style={{ color: 'var(--neg)' }}>
            <Icon name="trash" size={20} />
          </button>
        )
      }
      footer={
        <button class="btn block" disabled={!valid} onClick={save}>
          <Icon name="check" size={20} /> Speichern
        </button>
      }
    >
      <div class="stack">
        <Segmented
          value={kind}
          onChange={switchKind}
          options={[
            { value: 'expense', label: 'Ausgabe', cls: 'expense' },
            { value: 'income', label: 'Einnahme', cls: 'income' }
          ]}
        />

        {favs.length > 0 && (
          <div class="field">
            <span class="label">Favoriten</span>
            <div class="chips">
              {favs.map((t) => (
                <button key={t.id} class="chip" onClick={() => applyTemplate(t)}>
                  {app.cats.get(t.categoryId)?.icon} {t.name}
                  {t.amountMinor > 0 && <span class="muted"> · {formatMoney(t.amountMinor, t.currency)}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div class="amount-input">
            <input
              ref={amountRef}
              class="num"
              inputMode="decimal"
              placeholder="0,00"
              value={amountStr}
              aria-label="Betrag"
              style={{ color: kind === 'income' ? 'var(--pos)' : 'var(--text)' }}
              onInput={(e) => setAmountStr(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
            <span class="cur">{currency}</span>
          </div>
          {currency !== 'EUR' && (
            <div class="center small muted num">{eurMinor !== null ? `≈ ${formatEur(eurMinor)}` : fxLoading ? 'Kurs wird geladen …' : ' '}</div>
          )}
        </div>

        <div class="chips" role="radiogroup" aria-label="Währung">
          {currencyChips.map((c) => (
            <button
              key={c}
              class={`chip ${currency === c ? 'active' : ''}`}
              onClick={() => {
                setCurrency(c);
                setOtherCur(false);
                setManualRate(null);
              }}
            >
              {c}
            </button>
          ))}
          <button class={`chip ${otherCur ? 'active' : ''}`} onClick={() => setOtherCur(!otherCur)}>
            Andere …
          </button>
        </div>
        {otherCur && (
          <div class="field">
            <label for="cur-other">Währungscode (ISO, z. B. JPY, THB, MXN)</label>
            <input
              id="cur-other"
              class="input"
              list="cur-list"
              maxLength={3}
              autoCapitalize="characters"
              placeholder="z. B. JPY"
              onInput={(e) => {
                const v = e.currentTarget.value.toUpperCase().trim();
                if (isCurrencyCode(v)) {
                  setCurrency(v);
                  setManualRate(null);
                }
              }}
            />
            <datalist id="cur-list">
              {allCurrencyCodes().map((c) => (
                <option key={c} value={c}>
                  {currencyName(c)}
                </option>
              ))}
            </datalist>
          </div>
        )}

        {currency !== 'EUR' && (
          <div class="fx-box">
            {fxError && manualRate === '' && (
              <div class="row" style={{ color: 'var(--warn)', marginBottom: 8 }}>
                <Icon name="alert" size={18} /> <span class="small">{fxError}</span>
              </div>
            )}
            <div class="row between">
              <div class="small">
                {effRate ? (
                  <>
                    <span class="num bold">
                      1 {currency} = {formatRate(effRate.rate)} EUR
                    </span>
                    <div class="tiny muted">
                      {fxSourceLabel(effRate.source)}
                      {effRate.source !== 'manual' && ` · ${fmtDate(effRate.rateDate)}`}
                    </div>
                  </>
                ) : (
                  <span class="muted">{fxLoading ? 'Kurs wird geladen …' : 'Kein Kurs'}</span>
                )}
              </div>
              <button class="btn sm ghost" onClick={() => setManualRate(manualRate === null ? (effRate ? String(effRate.rate).replace('.', ',') : '') : null)}>
                {manualRate === null ? 'Anpassen' : 'Automatisch'}
              </button>
            </div>
            {manualRate !== null && (
              <div class="field" style={{ marginTop: 10 }}>
                <label for="rate">Eigener Kurs: 1 {currency} = … EUR</label>
                <input id="rate" class="input sm num" inputMode="decimal" value={manualRate} onInput={(e) => setManualRate(e.currentTarget.value)} />
              </div>
            )}
          </div>
        )}

        <div class="field">
          <label for="merchant">{kind === 'expense' ? 'Händler / Empfänger' : 'Von / Quelle'}</label>
          <input
            id="merchant"
            class="input"
            list="merchant-list"
            placeholder={kind === 'expense' ? 'z. B. Rewe, Tankstelle, Café' : 'z. B. Arbeitgeber'}
            value={merchant}
            onInput={(e) => setMerchant(e.currentTarget.value)}
          />
          <datalist id="merchant-list">
            {merchants.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {displayName && displayName !== merchant.trim() && (
            <span class="tiny muted">
              Wird angezeigt als „{displayName}“ (Mehr → Händler)
            </span>
          )}
        </div>

        <div class="field">
          <span class="label">Kategorie</span>
          <div class="cat-grid">
            {catsForKind.map((c) => (
              <button
                key={c.id}
                class={`cat-tile ${categoryId === c.id ? 'active' : ''}`}
                onClick={() => {
                  setCategoryId(c.id);
                  setCatTouched(true);
                }}
              >
                <CatIcon cat={c} small />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div class="row" style={{ gap: 12 }}>
          <div class="field grow">
            <label for="date">Datum</label>
            <input id="date" class="input" type="date" value={date} max="2200-12-31" onInput={(e) => setDate(e.currentTarget.value)} />
          </div>
        </div>

        <div class="field">
          <span class="label">Zahlungsart</span>
          <div class="chips wrap">
            {PAYMENT_METHODS.map((p) => (
              <button key={p} class={`chip ${payment === p ? 'active' : ''}`} onClick={() => setPayment(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        {isNew ? (
          <div class="field">
            <span class="label">Wiederholen</span>
            <div class="chips wrap">
              <button class={`chip ${repeat === 'none' ? 'active' : ''}`} onClick={() => setRepeat('none')}>
                Nie
              </button>
              {INTERVALS.map((i) => (
                <button key={i.value} class={`chip ${repeat === i.value ? 'active' : ''}`} onClick={() => setRepeat(i.value)}>
                  {i.label}
                </button>
              ))}
            </div>
            {repeat !== 'none' && (
              <span class="small muted">
                Wird ab {fmtDate(date)} automatisch {intervalLabel(repeat).toLowerCase()} gebucht. Verwalten unter Mehr → Wiederkehrende Buchungen.
                {date < todayISO() && ' Vergangene Termine bis heute werden nachgetragen.'}
              </span>
            )}
          </div>
        ) : (
          tx?.recurringId && (
            <div class="notice">
              <Icon name="repeat" size={20} />
              <div class="small">
                Teil einer Serie{series ? ` (${intervalLabel(series.interval).toLowerCase()}, nächster Termin ${fmtDate(series.nextDate)})` : ''}. Änderungen hier
                betreffen nur diese eine Buchung.
              </div>
            </div>
          )
        )}

        <div class="row between">
          <div>
            <div class="bold small">Als Favorit merken</div>
            <div class="tiny muted">Später mit einem Tipp auf der Übersicht buchen</div>
          </div>
          <Switch on={fav} onChange={setFav} />
        </div>
        {fav && (
          <div class="field">
            <label for="fav-name">Name des Favoriten</label>
            <input
              id="fav-name"
              class="input"
              placeholder={merchant.trim() || app.cats.get(categoryId)?.name || 'z. B. Kaffee'}
              value={favName}
              onInput={(e) => setFavName(e.currentTarget.value)}
            />
          </div>
        )}

        {!showMore ? (
          <button class="link" style={{ alignSelf: 'flex-start' }} onClick={() => setShowMore(true)}>
            + Beschreibung, Notizen & Tags
          </button>
        ) : (
          <>
            <div class="field">
              <label for="desc">Beschreibung / Verwendungszweck</label>
              <input id="desc" class="input" value={description} onInput={(e) => setDescription(e.currentTarget.value)} />
            </div>
            <div class="field">
              <label for="notes">Notizen</label>
              <textarea id="notes" class="textarea" value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />
            </div>
            <div class="field">
              <label for="tags">Tags (mit Komma getrennt)</label>
              <input id="tags" class="input" placeholder="z. B. urlaub-kanada, geschäftlich" value={tagsStr} onInput={(e) => setTagsStr(e.currentTarget.value)} />
            </div>
          </>
        )}

        {tx && tx.source !== 'manual' && (
          <div class="notice">
            <Icon name="file" size={20} />
            <div class="small">
              Importiert aus {tx.source === 'camt' ? 'CAMT.053' : 'CSV'}
              {tx.account ? ` · Konto ${tx.account}` : ''}
              {tx.currency !== 'EUR' && ` · Original ${formatMoney(tx.amountMinor, tx.currency)}`}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
