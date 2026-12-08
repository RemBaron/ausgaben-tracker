import { useEffect, useState } from 'preact/hooks';

export interface ToastMsg {
  id: number;
  text: string;
  kind: 'info' | 'err';
  action?: { label: string; run: () => void };
}

let seq = 0;
let items: ToastMsg[] = [];
const listeners = new Set<(t: ToastMsg[]) => void>();

function emit() {
  for (const l of listeners) l(items);
}

export function toast(text: string, opts: { kind?: 'info' | 'err'; action?: ToastMsg['action']; ms?: number } = {}): void {
  const t: ToastMsg = { id: ++seq, text, kind: opts.kind ?? 'info', action: opts.action };
  items = [...items, t].slice(-3);
  emit();
  setTimeout(() => {
    items = items.filter((x) => x.id !== t.id);
    emit();
  }, opts.ms ?? (opts.action ? 6000 : 3200));
}

export function toastError(e: unknown): void {
  toast(e instanceof Error ? e.message : String(e), { kind: 'err', ms: 5000 });
}

export function Toasts() {
  const [list, setList] = useState<ToastMsg[]>(items);
  useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={`toast ${t.kind === 'err' ? 'err' : ''}`}>
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                items = items.filter((x) => x.id !== t.id);
                emit();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
