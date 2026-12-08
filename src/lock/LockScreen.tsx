import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons';
import { failState, registerFail, resetFails, verifyBiometric, verifyPin, wipeAllData, type LockConfig } from './lock';

/** Ziffernblock – wird für Sperrbildschirm und PIN-Einrichtung genutzt. */
export function PinPad({
  length,
  onComplete,
  disabled,
  extraLeft
}: {
  length: number;
  onComplete: (pin: string) => Promise<boolean | void> | boolean | void;
  disabled?: boolean;
  extraLeft?: ComponentChildren;
}) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);
  const busy = useRef(false);

  const press = async (d: string) => {
    if (disabled || busy.current || pin.length >= length) return;
    const next = pin + d;
    setPin(next);
    if (next.length === length) {
      busy.current = true;
      const ok = await onComplete(next);
      busy.current = false;
      if (ok === false) {
        setShake(true);
        setTimeout(() => setShake(false), 400);
      }
      setPin('');
    }
  };

  // Hardware-Tastatur (PC)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <div class={`dots ${shake ? 'shake' : ''}`} aria-label={`${pin.length} von ${length} Ziffern`}>
        {Array.from({ length }, (_, i) => (
          <span key={i} class={`dot ${i < pin.length ? 'on' : ''}`} />
        ))}
      </div>
      <div class="pinpad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} disabled={disabled} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        {extraLeft ?? <span />}
        <button disabled={disabled} onClick={() => press('0')}>
          0
        </button>
        <button class="plain" aria-label="Löschen" disabled={disabled || !pin} onClick={() => setPin(pin.slice(0, -1))}>
          <Icon name="backspace" size={26} />
        </button>
      </div>
    </>
  );
}

export function LockScreen({ cfg, onUnlock }: { cfg: LockConfig; onUnlock: () => void }) {
  const [msg, setMsg] = useState('');
  const [wait, setWait] = useState(0);
  const triedBio = useRef(false);

  // Wartezeit nach zu vielen Fehlversuchen herunterzählen
  useEffect(() => {
    const tick = () => setWait(Math.max(0, Math.ceil((failState().until - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const bio = async () => {
    if (!cfg.bioCredId) return;
    const ok = await verifyBiometric(cfg.bioCredId);
    if (ok) {
      resetFails();
      onUnlock();
    }
  };

  useEffect(() => {
    if (cfg.bioCredId && !triedBio.current) {
      triedBio.current = true;
      setTimeout(bio, 300);
    }
  }, []);

  const onPin = async (pin: string) => {
    if (await verifyPin(cfg, pin)) {
      resetFails();
      onUnlock();
      return true;
    }
    const s = registerFail();
    setMsg(s.until ? 'Zu viele Fehlversuche – bitte warten.' : `Falsche PIN (${s.count}. Versuch)`);
    return false;
  };

  const forgot = async () => {
    if (!confirm('PIN vergessen?\n\nDie PIN lässt sich nicht zurücksetzen, weil alle Daten nur auf diesem Gerät liegen. Du kannst die App aber komplett zurücksetzen und danach dein letztes Backup wiederherstellen.\n\nAlle Daten jetzt löschen?')) return;
    if (!confirm('Wirklich ALLE Buchungen, Kategorien und Einstellungen löschen? Das kann nicht rückgängig gemacht werden.')) return;
    await wipeAllData();
    location.reload();
  };

  return (
    <div class="lock" role="dialog" aria-label="App gesperrt">
      <div class="row" style={{ gap: 10, flexDirection: 'column' }}>
        <div style={{ width: 56, height: 56, borderRadius: 18, background: 'rgba(255,255,255,.14)', display: 'grid', placeItems: 'center' }}>
          <Icon name="lock" size={28} />
        </div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>Ausgaben ist gesperrt</div>
        <div style={{ minHeight: 20, fontSize: 14, color: 'rgba(255,255,255,.8)' }}>{wait ? `Bitte ${wait} s warten` : msg || 'PIN eingeben'}</div>
      </div>
      <PinPad
        length={cfg.pinLength}
        onComplete={onPin}
        disabled={wait > 0}
        extraLeft={
          cfg.bioCredId ? (
            <button class="plain" aria-label="Mit Fingerabdruck entsperren" onClick={bio}>
              <Icon name="fingerprint" size={30} />
            </button>
          ) : undefined
        }
      />
      <button style={{ color: 'rgba(255,255,255,.75)', fontSize: 14, marginTop: 6 }} onClick={forgot}>
        PIN vergessen?
      </button>
    </div>
  );
}
