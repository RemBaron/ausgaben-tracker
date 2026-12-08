import { useEffect, useRef, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';

/** Reaktive Datenbankabfrage: rendert neu, sobald sich die abgefragten Tabellen ändern. */
export function useLive<T>(query: () => Promise<T> | T, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<{ v: T }>({ v: initial });
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue({ v }),
      error: (e) => console.error('liveQuery', e)
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value.v;
}

// ---------- Zurück-Taste (Android) schließt das oberste Sheet ----------

const stack: { close: () => void }[] = [];
let ignorePops = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--;
      return;
    }
    stack.pop()?.close();
  });
}

/** Registriert ein Overlay für die Zurück-Taste. Gibt eine Funktion zum Abmelden zurück. */
function pushBack(close: () => void): () => void {
  const entry = { close };
  stack.push(entry);
  history.pushState({ overlay: stack.length }, '');
  return () => {
    const i = stack.indexOf(entry);
    if (i >= 0) {
      stack.splice(i, 1);
      ignorePops++;
      history.back();
    }
  };
}

export function useBackButton(onClose: () => void): void {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => pushBack(() => ref.current()), []);
}

// ---------- Kleiner Persistenz-Helfer für Ansichtseinstellungen (pro Gerät) ----------

export function useStoredState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem(key, JSON.stringify(nv));
    } catch {
      /* ignore */
    }
  };
  return [v, set];
}
