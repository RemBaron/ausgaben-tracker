/**
 * App-Sperre: PIN (als PBKDF2-Hash gespeichert) + optional Fingerabdruck über WebAuthn.
 *
 * Der Fingerabdruck wird vom Android-System geprüft (Plattform-Authenticator mit userVerification);
 * die App sieht nie biometrische Daten, sie erhält nur „bestätigt“ oder „abgebrochen“.
 * Hinweis: Die Sperre schützt vor Blicken/Zugriff am entsperrten Handy. Die Daten in der Datenbank
 * selbst werden dadurch nicht verschlüsselt.
 */
import { db } from '../db/db';

export interface LockConfig {
  enabled: boolean;
  pinLength: number;
  salt: string;
  hash: string;
  iterations: number;
  /** WebAuthn-Credential-ID (base64url), falls Fingerabdruck aktiv */
  bioCredId?: string;
  /** Sperren nach so vielen Sekunden im Hintergrund (0 = sofort) */
  timeoutSec: number;
}

const KEY = 'lock';
const ITERATIONS = 150_000;

export async function getLockConfig(): Promise<LockConfig | null> {
  const e = await db.meta.get(KEY);
  const cfg = e?.value as LockConfig | undefined;
  return cfg?.enabled ? cfg : null;
}

export async function saveLockConfig(cfg: LockConfig | null): Promise<void> {
  if (cfg) await db.meta.put({ key: KEY, value: cfg });
  else await db.meta.delete(KEY);
  window.dispatchEvent(new Event('lockconfig'));
}

// ---------- Hilfsfunktionen ----------

function b64url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function random(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function pbkdf2(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return b64url(bits);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- PIN ----------

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function createPinConfig(pin: string, base?: Partial<LockConfig>): Promise<LockConfig> {
  const salt = random(16);
  return {
    enabled: true,
    pinLength: pin.length,
    salt: b64url(salt),
    hash: await pbkdf2(pin, salt, ITERATIONS),
    iterations: ITERATIONS,
    timeoutSec: base?.timeoutSec ?? 60,
    bioCredId: base?.bioCredId
  };
}

export async function verifyPin(cfg: LockConfig, pin: string): Promise<boolean> {
  const h = await pbkdf2(pin, fromB64url(cfg.salt), cfg.iterations);
  return constantTimeEqual(h, cfg.hash);
}

// ---------- Fehlversuche (Bremse gegen Durchprobieren) ----------

const FAIL_KEY = 'lock.fails';

export function failState(): { count: number; until: number } {
  try {
    return JSON.parse(localStorage.getItem(FAIL_KEY) ?? '') as { count: number; until: number };
  } catch {
    return { count: 0, until: 0 };
  }
}

/** Registriert einen Fehlversuch; ab 5 Fehlversuchen wachsende Wartezeit. */
export function registerFail(): { count: number; until: number } {
  const s = failState();
  const count = s.count + 1;
  const wait = count >= 5 ? Math.min(30 * 2 ** (count - 5), 15 * 60) * 1000 : 0;
  const next = { count, until: wait ? Date.now() + wait : 0 };
  try {
    localStorage.setItem(FAIL_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function resetFails(): void {
  try {
    localStorage.removeItem(FAIL_KEY);
  } catch {
    /* ignore */
  }
}

// ---------- Fingerabdruck (WebAuthn) ----------

export async function biometricAvailable(): Promise<boolean> {
  try {
    const PKC = window.PublicKeyCredential as unknown as { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } | undefined;
    return !!PKC?.isUserVerifyingPlatformAuthenticatorAvailable && (await PKC.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Registriert den Fingerabdruck (bzw. Geräte-Entsperrung) und liefert die Credential-ID. */
export async function registerBiometric(): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32) as BufferSource,
      rp: { name: 'Ausgaben' },
      user: { id: random(16) as BufferSource, name: 'ausgaben-app', displayName: 'Ausgaben' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 }
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none'
    }
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Fingerabdruck wurde nicht eingerichtet.');
  return b64url(cred.rawId);
}

/** Fragt den Fingerabdruck ab. true = vom System bestätigt. */
export async function verifyBiometric(credId: string): Promise<boolean> {
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: random(32) as BufferSource,
        allowCredentials: [{ type: 'public-key', id: fromB64url(credId) as BufferSource, transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000
      }
    });
    return !!res;
  } catch {
    return false;
  }
}

/** Notfall: alle Daten dieser App löschen (bei vergessener PIN). */
export async function wipeAllData(): Promise<void> {
  db.close();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('ausgaben-tracker');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
}
