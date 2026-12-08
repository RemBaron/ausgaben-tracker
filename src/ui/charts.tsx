import { formatEur } from '../domain/money';
import { monthShort } from '../lib/dates';
import type { CategorySum, MonthPoint } from '../domain/stats';

/** Ringdiagramm der Ausgaben nach Kategorie. */
export function Donut({ data, total, size = 150 }: { data: CategorySum[]; total: number; size?: number }) {
  const stroke = 18;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = data.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Ausgaben nach Kategorie">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" stroke-width={stroke} />
      {total > 0 &&
        data.map((d) => {
          const len = (d.sum / total) * c;
          const seg = (
            <circle
              key={d.categoryId}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={d.category?.color ?? '#94a3b8'}
              stroke-width={stroke}
              stroke-dasharray={`${Math.max(0, len - gap)} ${c}`}
              stroke-dashoffset={-offset}
              stroke-linecap="butt"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          offset += len;
          return seg;
        })}
      <text x="50%" y="46%" text-anchor="middle" font-size="12" fill="var(--muted)">
        Ausgaben
      </text>
      <text x="50%" y="60%" text-anchor="middle" font-size="16" font-weight="750" fill="var(--text)" class="num">
        {formatEur(total, { compact: true })}
      </text>
    </svg>
  );
}

/** Balken: Ausgaben (blau) und Einnahmen (grün) der letzten Monate. */
export function MonthBars({ points, active, onSelect }: { points: MonthPoint[]; active: string; onSelect?: (m: string) => void }) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.expense, p.income)));
  return (
    <div class="bars">
      {points.map((p) => (
        <button
          key={p.month}
          class={`col ${p.month === active ? 'active' : ''}`}
          onClick={() => onSelect?.(p.month)}
          title={`${p.month}: Ausgaben ${formatEur(p.expense)}, Einnahmen ${formatEur(p.income)}`}
        >
          <div class="pair">
            <div class="b exp" style={{ height: `${(p.expense / max) * 100}%` }} />
            <div class="b inc" style={{ height: `${(p.income / max) * 100}%` }} />
          </div>
          <div class="lbl">{monthShort(p.month)}</div>
        </button>
      ))}
    </div>
  );
}
