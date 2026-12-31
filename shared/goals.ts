import type { Goal, Reminder, TimeRow } from './types.ts';

/** What was counted by hand, and `step` for every linked reminder that is done. */
export const reached = (g: Goal, reminders: Pick<Reminder, 'goal_id' | 'completed_at' | 'parent_id'>[]) =>
  Math.max(0, g.done + (g.step || 1) * reminders.filter((r) => r.goal_id === g.id && r.completed_at && !r.parent_id).length);

/** Time spent, also while the clock runs. */
export const spent = (t: Pick<TimeRow, 'ms' | 'running'>, now = Date.now()) => Math.max(0, t.ms + (t.running ? Math.max(0, now - Date.parse(t.running)) : 0));
export const clockText = (ms: number) => { const s = Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
export const spentText = (ms: number) => { const m = Math.round(ms / 60e3), h = Math.floor(m / 60); return m < 1 ? 'Under a minute' : !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`; };
