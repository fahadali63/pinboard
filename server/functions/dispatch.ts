// Called every 5 minutes with CRON_SECRET: sends due reminders and Dates alerts as push notifications, and empties old trash.
import { db, nextRev, profileOf } from '../lib/db.ts';
import { handler, json, optEnv, safeEqual } from '../lib/env.ts';
import { notifyUser } from '../lib/notify.ts';
import { removeFiles } from '../lib/files.ts';
import { localParts, zonedToUtc, ymdOf } from '../../shared/time.ts';
import { latestDue } from '../../shared/recur.ts';
import { inQuiet } from '../../shared/quiet.ts';
import { allDayItems, nextOccurrence, resolveDates, daysBetween, milestoneLabel, whenLabel } from '../../shared/dates.ts';
import type { Reminder, KeepDate } from '../../shared/types.ts';

const STALE_MS = 24 * 3600e3;     // nothing older than a day is announced
const DATE_GRACE_MS = 6 * 3600e3; // special-day alerts may go out up to 6 hours late

export async function run(now = new Date()) {
  const { rows, push, counters } = await db();
  const profiles = new Map<string, ReturnType<typeof profileOf>>();
  const prof = (u: string) => { if (!profiles.has(u)) profiles.set(u, profileOf(u)); return profiles.get(u)!; };
  const live = { t: 'reminders' as const, deleted: { $ne: true }, 'data.completed_at': null };
  let sent = 0;

  // 1) Due now. `sent` remembers the time already announced, so moving a reminder makes it ring again.
  const due = await rows.find({ ...live, 'data.due_at': { $lte: now.toISOString(), $gt: '' }, $or: [{ 'data.due_at': { $gt: new Date(now.getTime() - STALE_MS).toISOString() } }, { 'data.repeat': { $type: 'object' } }] }).limit(2000).toArray();
  for (const row of due) {
    const r = row.data as unknown as Reminder;
    const p = await prof(row.user);
    const at = latestDue(r.due_at!, r.repeat, p.timezone, now).toISOString();
    if (row.sent === at || now.getTime() - Date.parse(at) > STALE_MS || inQuiet(p.settings.quiet, p.timezone, now)) continue;
    if (!(await rows.updateOne({ _id: row._id, sent: { $ne: at } }, { $set: { sent: at } })).modifiedCount) continue;
    sent += await notifyUser(row.user, p.settings, { title: r.title, body: r.notes ?? '', tag: `r:${row.id}`, url: `/app/#/reminders?open=${row.id}`, reminderId: row.id });
  }

  // 2) Early alerts ("15 minutes before").
  const early = await rows.find({ ...live, 'data.early_minutes': { $gt: 0 }, 'data.due_at': { $gt: now.toISOString(), $lte: new Date(now.getTime() + 14 * 864e5).toISOString() } }).limit(2000).toArray();
  for (const row of early) {
    const r = row.data as unknown as Reminder;
    if (row.early === r.due_at || Date.parse(r.due_at!) - r.early_minutes * 60e3 > now.getTime()) continue;
    const p = await prof(row.user);
    if (inQuiet(p.settings.quiet, p.timezone, now)) continue;
    if (!(await rows.updateOne({ _id: row._id, early: { $ne: r.due_at! } }, { $set: { early: r.due_at! } })).modifiedCount) continue;
    const left = Math.max(1, Math.round((Date.parse(r.due_at!) - now.getTime()) / 60e3));
    const lead = left >= 1440 ? `${Math.round(left / 1440)} d` : left >= 60 ? `${Math.round(left / 60)} h` : `${left} min`;
    sent += await notifyUser(row.user, p.settings, { title: r.title, body: `Due in ${lead}`, tag: `re:${row.id}`, url: `/app/#/reminders?open=${row.id}`, reminderId: row.id });
  }

  // 3) Birthdays, anniversaries and special days, for people with alerts on.
  for (const user of await push.distinct('user')) {
    const p = await prof(user);
    if (inQuiet(p.settings.quiet, p.timezone, now)) continue;
    const mine = (await rows.find({ user, t: 'dates', deleted: { $ne: true } }).toArray()).map((r) => ({ id: r.id, ...r.data }) as unknown as KeepDate);
    const day = localParts(now, p.timezone);
    for (const item of allDayItems(mine, resolveDates(p.settings))) {
      if (item.kind === 'mine' ? p.settings.dateAlerts === false : p.settings.specialAlerts === false || !p.settings.dates) continue;
      const occ = nextOccurrence(item, day);
      if (!occ) continue;
      for (const a of item.alerts) {
        const [hh, mm] = a.time.split(':').map(Number);
        const late = now.getTime() - zonedToUtc(occ.y, occ.m, occ.d - a.days, hh, mm, p.timezone).getTime();
        if (late < 0 || late > DATE_GRACE_MS) continue;
        const once = await counters.updateOne({ _id: `day:${user}:${item.id}:${ymdOf(occ)}:${a.days}:${a.time}` }, { $setOnInsert: { n: 1, until: new Date(now.getTime() + 2 * 864e5) } }, { upsert: true });
        if (!once.upsertedCount) continue;
        const n = daysBetween(day, occ);
        sent += await notifyUser(user, p.settings, { title: n === 0 ? `Today: ${item.title}` : `${item.title}: ${whenLabel(n).toLowerCase()}`, body: [milestoneLabel(item, occ), item.idea].filter(Boolean).join(' · '), tag: `d:${item.id}`, url: '/app/#/dates' });
      }
    }
  }

  // 4) Recently Deleted keeps notes for 30 days.
  const old = await rows.find({ t: 'notes', deleted: { $ne: true }, 'data.trashed_at': { $type: 'string', $lt: new Date(now.getTime() - 30 * 864e5).toISOString() } }).limit(50).toArray();
  for (const n of old) {
    await removeFiles(n.user, Array.isArray(n.data.files) ? n.data.files as string[] : []);
    await rows.updateOne({ _id: n._id }, { $set: { deleted: true, data: {}, rev: await nextRev(n.user), at: now } });
  }
  return { sent, purged: old.length };
}

export default handler(async (req) => {
  const secret = optEnv('CRON_SECRET');
  if (secret.length < 16) return json({ error: 'Set CRON_SECRET to turn on reminders in closed browsers.' }, 503);
  if (!safeEqual(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return json({ error: 'Not allowed' }, 401);
  return json(await run());
});

export const paths = ['/api/dispatch'];
