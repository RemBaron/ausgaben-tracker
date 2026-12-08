const pad = (n: number) => String(n).padStart(2, '0');

/** Heutiges Datum (lokale Zeit) als `YYYY-MM-DD`. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `YYYY-MM` des heutigen Tages. */
export function currentMonth(): string {
  return todayISO().slice(0, 7);
}

/** Baut ein ISO-Datum und prüft es auf Gültigkeit (z. B. kein 31.02.). */
export function ymd(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Verschiebt einen Monat `YYYY-MM` um n Monate. */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** Anzahl Tage eines Monats `YYYY-MM`. */
export function daysInMonthOf(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function monthShort(ym: string): string {
  return MONTHS_SHORT[Number(ym.slice(5, 7)) - 1] ?? ym;
}

/** „Heute“, „Gestern“ oder „Mo, 7. Dez. 2026“ */
export function dayLabel(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'Heute';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return 'Gestern';
  const [yy, mm, dd] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()];
  const yearPart = String(yy) === today.slice(0, 4) ? '' : ` ${yy}`;
  return `${wd}, ${dd}. ${MONTHS_SHORT[mm - 1]}.${yearPart}`;
}

/** `07.12.2026` */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
