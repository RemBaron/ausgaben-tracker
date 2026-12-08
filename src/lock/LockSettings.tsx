import { useEffect, useState } from 'preact/hooks';
import { Segmented, Sheet, Switch } from '../ui/components';
import { Icon } from '../ui/icons';
import { toast, toastError } from '../ui/toast';
import { PinPad } from './LockScreen';
import {
  biometricAvailable,
  createPinConfig,
  getLockConfig,
  registerBiometric,
  saveLockConfig,
  verifyBiometric,
  verifyPin,
  type LockConfig
} from './lock';

type Step = { kind: 'menu' } | { kind: 'new1'; length: number } | { kind: 'new2'; first: string } | { kind: 'verify'; then: 'disable' | 'change' };

const TIMEOUTS = [
  { value: '0', label: 'Sofort' },
  { value: '60', label: '1 Min' },
  { value: '300', label: '5 Min' },
  { value: '900', label: '15 Min' }
];

export function LockSettingsSheet({ onClose, onLockNow }: { onClose: () => void; onLockNow: () => void }) {
  const [cfg, setCfg] = useState<LockConfig | null | undefined>(undefined);
  const [step, setStep] = useState<Step>({ kind: 'menu' });
  const [bioOk, setBioOk] = useState(false);
  const [pinLength, setPinLength] = useState(4);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    getLockConfig().then(setCfg);
    biometricAvailable().then(setBioOk);
  }, []);

  const save = async (c: LockConfig | null) => {
    await saveLockConfig(c);
    setCfg(c);
  };

  const toggleBio = async (on: boolean) => {
    if (!cfg) return;
    try {
      if (on) {
        const id = await registerBiometric();
        // direkt einmal prüfen, damit sicher ist, dass es funktioniert
        if (!(await verifyBiometric(id))) throw new Error('Fingerabdruck konnte nicht bestätigt werden.');
        await save({ ...cfg, bioCredId: id });
        toast('Fingerabdruck aktiviert');
      } else {
        await save({ ...cfg, bioCredId: undefined });
        toast('Fingerabdruck deaktiviert');
      }
    } catch (e) {
      toastError(e instanceof DOMException ? new Error('Abgebrochen oder auf diesem Gerät nicht verfügbar.') : e);
    }
  };

  const pinStep = (title: string, sub: string, length: number, onDone: (pin: string) => Promise<boolean | void>) => (
    <div class="lock inline">
      <div style={{ fontSize: 18, fontWeight: 700 }}>{title}</div>
      <div style={{ fontSize: 14, color: 'rgba(255,255,255,.8)', minHeight: 20 }}>{msg || sub}</div>
      <PinPad length={length} onComplete={onDone} />
      <button style={{ color: 'rgba(255,255,255,.8)', fontSize: 14 }} onClick={() => { setMsg(''); setStep({ kind: 'menu' }); }}>
        Abbrechen
      </button>
    </div>
  );

  let body;
  if (cfg === undefined) body = null;
  else if (step.kind === 'new1')
    body = pinStep(cfg ? 'Neue PIN' : 'PIN festlegen', `${step.length} Ziffern eingeben`, step.length, async (pin) => {
      setMsg('');
      setStep({ kind: 'new2', first: pin });
    });
  else if (step.kind === 'new2')
    body = pinStep('PIN wiederholen', 'Zur Bestätigung noch einmal eingeben', step.first.length, async (pin) => {
      if (pin !== step.first) {
        setMsg('PINs stimmen nicht überein – noch einmal');
        setStep({ kind: 'new1', length: step.first.length });
        return false;
      }
      try {
        await save(await createPinConfig(pin, cfg ?? undefined));
        setMsg('');
        setStep({ kind: 'menu' });
        toast(cfg ? 'PIN geändert' : 'App-Sperre aktiviert');
      } catch (e) {
        toastError(e);
      }
    });
  else if (step.kind === 'verify' && cfg)
    body = pinStep('Aktuelle PIN', 'Zur Bestätigung eingeben', cfg.pinLength, async (pin) => {
      if (!(await verifyPin(cfg, pin))) {
        setMsg('Falsche PIN');
        return false;
      }
      setMsg('');
      if (step.then === 'disable') {
        await save(null);
        setStep({ kind: 'menu' });
        toast('App-Sperre deaktiviert');
      } else {
        setStep({ kind: 'new1', length: cfg.pinLength });
      }
    });
  else if (!cfg)
    body = (
      <div class="stack">
        <div class="notice">
          <Icon name="lock" size={20} />
          <div class="small">
            Schützt die App beim Öffnen mit einer <b>PIN</b> und optional deinem <b>Fingerabdruck</b>. Der Fingerabdruck wird von Android geprüft – die App
            bekommt ihn nie zu sehen.
          </div>
        </div>
        <div class="field">
          <span class="label">Länge der PIN</span>
          <Segmented
            value={String(pinLength)}
            onChange={(v) => setPinLength(Number(v))}
            options={[
              { value: '4', label: '4 Ziffern' },
              { value: '6', label: '6 Ziffern' }
            ]}
          />
        </div>
        <button class="btn block" onClick={() => setStep({ kind: 'new1', length: pinLength })}>
          <Icon name="lock" size={20} /> PIN festlegen
        </button>
        <p class="tiny muted" style={{ margin: 0 }}>
          Wichtig: Eine vergessene PIN kann nicht zurückgesetzt werden (es gibt keinen Server). Dann hilft nur, die App zurückzusetzen und ein Backup
          wiederherzustellen – mach also vorher ein Backup.
        </p>
      </div>
    );
  else
    body = (
      <div class="stack">
        <div class="notice">
          <Icon name="check" size={20} />
          <div class="small">
            <b>App-Sperre ist aktiv</b> ({cfg.pinLength}-stellige PIN{cfg.bioCredId ? ' + Fingerabdruck' : ''}).
          </div>
        </div>
        <div class="row between">
          <div>
            <div class="bold small">Mit Fingerabdruck entsperren</div>
            <div class="tiny muted">{bioOk ? 'Nutzt die Entsperrung deines Handys' : 'Auf diesem Gerät/Browser nicht verfügbar'}</div>
          </div>
          <Switch on={!!cfg.bioCredId} onChange={(v) => (bioOk || !v ? toggleBio(v) : undefined)} label="Fingerabdruck" />
        </div>
        <div class="field">
          <span class="label">Sperren, wenn die App im Hintergrund war für</span>
          <Segmented value={String(cfg.timeoutSec)} onChange={(v) => save({ ...cfg, timeoutSec: Number(v) })} options={TIMEOUTS} />
        </div>
        <button class="btn secondary" onClick={() => setStep({ kind: 'verify', then: 'change' })}>
          PIN ändern
        </button>
        <button
          class="btn ghost"
          onClick={() => {
            onClose();
            onLockNow();
          }}
        >
          <Icon name="lock" size={18} /> Jetzt sperren
        </button>
        <button class="btn danger" onClick={() => setStep({ kind: 'verify', then: 'disable' })}>
          App-Sperre deaktivieren
        </button>
      </div>
    );

  return (
    <Sheet title="App-Sperre" onClose={onClose}>
      {body}
    </Sheet>
  );
}
