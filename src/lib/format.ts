import type { Reminder } from '../../shared/types.ts';

const DAY = 864e5;
export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Whole calendar days from today; clock changes don't matter. */
export const dayDiff = (d: Date, from = new Date()) => Math.round((startOfDay(d).getTime() - startOfDay(from).getTime()) / DAY);

export function relDay(d: Date) {
  const n = dayDiff(d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}
export const timeOf = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const longDay = (d = new Date()) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtWhen = (d: Date, allDay = false) => (allDay ? relDay(d) : `${relDay(d)}, ${timeOf(d)}`);
export const dueLabel = (r: Pick<Reminder, 'due_at' | 'all_day'>) => (r.due_at ? fmtWhen(new Date(r.due_at), r.all_day) : '');
/** "HH:mm" → "9:00 AM" the way this device writes it. */
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return timeOf(new Date(2020, 0, 1, h, m)); };

export function isOverdue(r: Pick<Reminder, 'due_at' | 'all_day' | 'completed_at'>, now = new Date()) {
  if (!r.due_at || r.completed_at) return false;
  const d = new Date(r.due_at);
  return r.all_day ? dayDiff(d, now) < 0 : d < now;
}
export const isToday = (iso: string | null, now = new Date()) => !!iso && dayDiff(new Date(iso), now) === 0;

export function noteStamp(iso: string) {
  const d = new Date(iso);
  const n = -dayDiff(d);
  if (n < 1) return timeOf(d);
  if (n < 2) return 'Yesterday';
  if (n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

const p2 = (n: number) => String(n).padStart(2, '0');
export const toDateInput = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toTimeInput = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const fromInputs = (date: string, time: string) => new Date(`${date}T${time || '09:00'}`);

/** List colours. Older names from Pinboard 2 are read too. */
export const LIST_COLORS = ['blue', 'green', 'lilac', 'peach', 'amber', 'coral', 'volt', 'ink'] as const;
const OLD_LIST: Record<string, string> = { brass: 'amber', purple: 'lilac', orange: 'peach', red: 'coral', gray: 'ink' };
export const listColor = (k: string | null | undefined) => `var(--list-${(LIST_COLORS as readonly string[]).includes(k ?? '') ? k : OLD_LIST[k ?? ''] ?? 'ink'})`;

export const PAPERS = ['white', 'yellow', 'green', 'blue', 'peach', 'lilac', 'sand'] as const;
const OLD_PAPER: Record<string, string> = { butter: 'yellow', sage: 'green', sky: 'blue', blush: 'peach' };
export const paperOf = (c: string | null | undefined) => ((PAPERS as readonly string[]).includes(c ?? '') ? c! : OLD_PAPER[c ?? ''] ?? 'white');

/** Only web and mail links are ever rendered as links. */
export function safeUrl(u: string | null | undefined) {
  if (!u) return null;
  try { const p = new URL(/^[a-z]+:/i.test(u) ? u : `https://${u}`); return ['http:', 'https:', 'mailto:'].includes(p.protocol) ? p.href : null; } catch { return null; }
}
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const fmtSize = (n = 0) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export const initials = (name: string) => name.trim().split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'P';
export const greeting = (h = new Date().getHours()) => (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
export const cityOf = (tz: string) => tz.split('/').pop()!.replace(/_/g, ' ');
/** The text under a note's title, on one line, without checklist marks. */
export const snippet = (plain: string) => plain.split('\n').slice(1).map((l) => l.replace(/^\s*(\[[ x]?\]|-)\s*/, '')).filter(Boolean).join(' ').trim();
