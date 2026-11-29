// Runs every minute: sends due reminders and Dates alerts as push notifications.
import type { Config } from '@netlify/functions';
import { db } from '../lib/env.ts';
import { notifyUser } from '../lib/notify.ts';
import { localParts, zonedToUtc, ymdOf } from '../../shared/time.ts';
import { allDayItems, nextOccurrence, resolveDates, daysBetween, milestoneLabel, whenLabel } from '../../shared/dates.ts';
import type { Profile, Reminder, KeepDate } from '../../shared/types.ts';

const STALE_MS = 24 * 3600e3;      // reminders older than this are marked sent silently
const DATE_GRACE_MS = 6 * 3600e3;  // special-day alerts may fire up to 6h late (matches v1)

export default async () => {
  const sb = db();
  const now = new Date();
  const profiles = new Map<string, Profile>();
  const profileOf = async (id: string) => {
    if (!profiles.has(id)) {
      const { data } = await sb.from('profiles').select('*').eq('id', id).single();
      if (data) profiles.set(id, data as Profile);
    }
    return profiles.get(id);
  };
  let sent = 0;

  // 1) Reminders due now
  const { data: due } = await sb.from('reminders').select('*')
    .is('completed_at', null).is('notified_at', null).not('due_at', 'is', null)
    .lte('due_at', now.toISOString()).limit(200);
  for (const r of (due ?? []) as Reminder[]) {
    await sb.from('reminders').update({ notified_at: now.toISOString() }).eq('id', r.id).is('notified_at', null);
    if (now.getTime() - new Date(r.due_at!).getTime() > STALE_MS) continue;
    const p = await profileOf(r.user_id);
    if (!p) continue;
    await notifyUser(p, { title: r.title, body: r.notes ?? '', tag: `r:${r.id}`, url: `/?reminder=${r.id}`, reminderId: r.id });
    sent++;
  }

  // 2) Early alerts ("15 minutes before")
  const horizon = new Date(now.getTime() + 7 * 864e5).toISOString();
  const { data: early } = await sb.from('reminders').select('*')
    .is('completed_at', null).is('early_notified_at', null).gt('early_minutes', 0)
    .gt('due_at', now.toISOString()).lte('due_at', horizon).limit(500);
  for (const r of (early ?? []) as Reminder[]) {
    const at = new Date(r.due_at!).getTime() - r.early_minutes * 60e3;
    if (at > now.getTime()) continue;
    await sb.from('reminders').update({ early_notified_at: now.toISOString() }).eq('id', r.id);
    const p = await profileOf(r.user_id);
    if (!p) continue;
    const mins = r.early_minutes;
    const lead = mins >= 1440 ? `${Math.round(mins / 1440)} day(s)` : mins >= 60 ? `${Math.round(mins / 60)} hour(s)` : `${mins} min`;
    await notifyUser(p, { title: r.title, body: `Due in ${lead}`, tag: `re:${r.id}`, url: `/?reminder=${r.id}`, reminderId: r.id });
    sent++;
  }

  // 3) Dates (special days). Each alert = {days before, local time}.
  const { data: dates } = await sb.from('dates').select('*');
  const byUser = new Map<string, KeepDate[]>();
  for (const d of (dates ?? []) as KeepDate[]) byUser.set(d.user_id, [...(byUser.get(d.user_id) ?? []), d]);
  // Users who only follow preset special days still get alerts once they've set up Dates.
  const { data: dayUsers } = await sb.from('profiles').select('*').or('settings->dates.not.is.null,settings->keepsake.not.is.null');
  for (const p of (dayUsers ?? []) as Profile[]) { profiles.set(p.id, p); if (!byUser.has(p.id)) byUser.set(p.id, []); }

  for (const [userId, list] of byUser) {
    const p = await profileOf(userId);
    if (!p) continue;
    const tz = p.timezone || 'UTC';
    const st = resolveDates(p.settings);
    const today = localParts(now, tz);
    const candidates: { key: string; title: string; body: string; tag: string }[] = [];
    for (const item of allDayItems(list, st)) {
      const occ = nextOccurrence(item, { y: today.y, m: today.m, d: today.d });
      if (!occ) continue;
      for (const a of item.alerts) {
        const [hh, mm] = a.time.split(':').map(Number);
        const fireAt = zonedToUtc(occ.y, occ.m, occ.d - a.days, hh, mm, tz);
        const late = now.getTime() - fireAt.getTime();
        if (late < 0 || late > DATE_GRACE_MS) continue;
        const n = daysBetween(today, occ);
        const extra = milestoneLabel(item, occ);
        candidates.push({
          key: `${item.id}:${ymdOf(occ)}:${a.days}:${a.time}`,
          title: n === 0 ? `Today: ${item.title}` : `${item.title}: ${whenLabel(n).toLowerCase()}`,
          body: [extra, item.idea].filter(Boolean).join(' · '),
          tag: `d:${item.id}`,
        });
      }
    }
    for (const c of candidates) {
      const { error } = await sb.from('alerts_sent').insert({ user_id: userId, key: c.key });
      if (error) continue; // already sent
      await notifyUser(p, { title: c.title, body: c.body, tag: c.tag, url: '/?view=days' });
      sent++;
    }
  }

  // 4) Recently Deleted keeps notes for 30 days.
  const cutoff = new Date(now.getTime() - 30 * 864e5).toISOString();
  const { data: old } = await sb.from('notes').select('id').lt('trashed_at', cutoff).limit(50);
  if (old?.length) {
    const ids = old.map((n) => n.id);
    const { data: files } = await sb.from('attachments').select('path').in('note_id', ids);
    if (files?.length) await sb.storage.from('attachments').remove(files.map((f) => f.path));
    await sb.from('notes').delete().in('id', ids);
  }

  return new Response(JSON.stringify({ sent, purged: old?.length ?? 0 }), { headers: { 'content-type': 'application/json' } });
};

export const config: Config = { schedule: '* * * * *' };
