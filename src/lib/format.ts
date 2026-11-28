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

/** List identity dots. Decorative only: list names stay in ink. */
export const LIST_COLORS: Record<string, string> = {
  brass: '#E6AF2E', blue: '#2F5FD0', green: '#2B7A4B', red: '#B42318',
  orange: '#B54708', purple: '#6A55C2', gray: '#85877F',
};
export const listColor = (k: string | null | undefined) => LIST_COLORS[k ?? ''] ?? LIST_COLORS.gray;

/** Brand note colours. Pale enough that ink and ink-muted pass 4.5:1 on all of them, both themes. */
export const NOTE_COLORS = ['butter', 'sage', 'sky', 'blush', 'lilac', 'sand'] as const;
export const noteColor = (c: string | null | undefined) => (c && (NOTE_COLORS as readonly string[]).includes(c) ? `var(--note-${c})` : null);

/** Only http(s) and mailto links are ever rendered as links. */
export function safeUrl(u: string | null | undefined) {
  if (!u) return null;
  try { const p = new URL(u, location.origin); return ['http:', 'https:', 'mailto:'].includes(p.protocol) ? p.href : null; } catch { return null; }
}

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
