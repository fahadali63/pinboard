import type { Reminder } from '../../shared/types';

const DAY = 864e5;
const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function relDay(d: Date) {
  const n = Math.round((startOfDay(d).getTime() - startOfDay().getTime()) / DAY);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

export const timeOf = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function dueLabel(r: Pick<Reminder, 'due_at' | 'all_day'>) {
  if (!r.due_at) return '';
  const d = new Date(r.due_at);
  return r.all_day ? relDay(d) : `${relDay(d)}, ${timeOf(d)}`;
}

export function isOverdue(r: Pick<Reminder, 'due_at' | 'all_day' | 'completed_at'>) {
  if (!r.due_at || r.completed_at) return false;
  const d = new Date(r.due_at);
  return r.all_day ? startOfDay(d) < startOfDay() : d.getTime() < Date.now();
}

export function isToday(r: Pick<Reminder, 'due_at'>) {
  if (!r.due_at) return false;
  return startOfDay(new Date(r.due_at)).getTime() <= startOfDay().getTime();
}

/** Note list timestamp: time today, weekday this week, date otherwise (Apple Notes style). */
export function noteStamp(iso: string) {
  const d = new Date(iso);
  const days = (startOfDay().getTime() - startOfDay(d).getTime()) / DAY;
  if (days < 1) return timeOf(d);
  if (days < 2) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
}

/** <input type="datetime-local"> value ⇄ ISO */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export const LIST_COLORS: Record<string, string> = {
  red: '#e5484d', orange: '#f76b15', yellow: '#e2a336', green: '#30a46c', teal: '#12a594',
  blue: '#3e7bfa', indigo: '#5b5bd6', purple: '#8e4ec6', pink: '#d6409f', brown: '#a07553', gray: '#8b8d98',
};

/** Keep-style note colours (light, dark) */
export const NOTE_COLORS: Record<string, [string, string]> = {
  coral: ['#faafa8', '#77172e'], peach: ['#f39f76', '#692b17'], sand: ['#fff8b8', '#7c4a03'],
  mint: ['#e2f6d3', '#264d3b'], sage: ['#b4ddd3', '#0c625d'], fog: ['#d4e4ed', '#256377'],
  storm: ['#aeccdc', '#284255'], dusk: ['#d3bfdb', '#472e5b'], blossom: ['#f6e2dd', '#6c394f'], clay: ['#e9e3d4', '#4b443a'],
};

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
