// Works out which alerts are coming, for devices that ring by themselves (Android, desktop, an open tab).
// Follows the same rules as the server's sender, netlify/functions/dispatch.ts.
import type { KeepDate, Profile, Reminder } from '../../shared/types';
import { allDayItems, daysBetween, milestoneLabel, nextOccurrence, resolveDates, whenLabel } from '../../shared/dates';
import { inQuiet } from '../../shared/quiet';
import { nextDue } from '../../shared/recur';
import { dayNum, fromDayNum, localParts, zonedToUtc } from '../../shared/time';

export type LocalAlert = { at: Date; title: string; body: string; tag: string; url: string; reminderId?: string };

/** Moves an alert that falls in quiet hours to the moment they end. */
function afterQuiet(at: Date, p: Profile) {
  if (!inQuiet(p.settings.quiet, p.timezone, at)) return at;
  const [h, m] = p.settings.quiet!.to.split(':').map(Number);
  const l = localParts(at, p.timezone);
  const t = zonedToUtc(l.y, l.m, l.d, h, m, p.timezone);
  return t > at ? t : new Date(t.getTime() + 864e5);
}

export function upcomingAlerts(reminders: Reminder[], dates: KeepDate[], p: Profile, from: Date, to: Date, max = 60): LocalAlert[] {
  if (p.settings.pushReminders === false) return [];
  const out: LocalAlert[] = [];
  const add = (at: Date, a: Omit<LocalAlert, 'at'>) => { const t = afterQuiet(at, p); if (t > from && t <= to) out.push({ at: t, ...a }); };
  for (const r of reminders) {
    if (r.completed_at || !r.due_at || r.parent_id) continue;
    const base = { title: r.title, url: `/reminders?open=${r.id}`, reminderId: r.id };
    let due: Date | null = new Date(r.due_at);
    if (due <= from && r.repeat) due = nextDue(r.due_at, r.repeat, p.timezone, from);
    if (r.early_minutes && Date.parse(r.due_at) > from.getTime()) {
      const lead = r.early_minutes >= 1440 ? `${Math.round(r.early_minutes / 1440)} d` : r.early_minutes >= 60 ? `${Math.round(r.early_minutes / 60)} h` : `${r.early_minutes} min`;
      add(new Date(Date.parse(r.due_at) - r.early_minutes * 60e3), { ...base, body: `Due in ${lead}`, tag: `re:${r.id}` });
    }
    // A few rounds ahead, so a repeating reminder keeps ringing when the app stays closed.
    for (let i = 0; due && due <= to && i < 5; i++) { add(due, { ...base, body: r.notes ?? '', tag: `r:${r.id}` }); due = r.repeat ? nextDue(due.toISOString(), r.repeat, p.timezone, due) : null; }
  }
  const today = localParts(from, p.timezone);
  for (const item of allDayItems(dates, resolveDates(p.settings))) {
    if (item.kind === 'mine' ? p.settings.dateAlerts === false : p.settings.specialAlerts === false || !p.settings.dates) continue;
    const occ = nextOccurrence(item, today);
    if (!occ) continue;
    for (const a of item.alerts) {
      const [hh, mm] = a.time.split(':').map(Number);
      const d = fromDayNum(dayNum(occ.y, occ.m, occ.d) - a.days);
      const n = daysBetween(d, occ);
      add(zonedToUtc(d.y, d.m, d.d, hh, mm, p.timezone), { title: n === 0 ? `Today: ${item.title}` : `${item.title}: ${whenLabel(n).toLowerCase()}`, body: [milestoneLabel(item, occ), item.idea].filter(Boolean).join(' · '), tag: `d:${item.id}:${a.days}`, url: '/dates' });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, max);
}
