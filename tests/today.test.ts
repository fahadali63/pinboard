import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Reminder } from '../shared/types.ts';
import { asTodo, doneByDay, onDay, summary, weekStart } from '../src/lib/today.ts';
import { toDateInput } from '../src/lib/format.ts';

/** Runs `fn` as if this device were in `tz`. */
const inZone = (tz: string, fn: () => void) => { const was = process.env.TZ; process.env.TZ = tz; try { fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };
let n = 0;
const rem = (x: Partial<Reminder>): Reminder => ({ id: `r${++n}`, list_id: null, note_id: null, parent_id: null, title: 'x', notes: null, due_at: null, all_day: false, repeat: null, early_minutes: 0, priority: 0, flagged: false, tags: [], url: null, completed_at: null, source: 'app', sort: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...x });
const counts = (rs: Reminder[], now: Date) => doneByDay(rs, now).map((d) => d.count);

test('today is split into overdue, due, coming up and undated', () => inZone('Asia/Karachi', () => {
  const now = new Date('2026-12-16T07:00:00Z'); // Wednesday noon
  const late = rem({ due_at: '2026-12-16T06:00:00Z' }), older = rem({ due_at: '2026-12-10T06:00:00Z' });
  const t = summary([
    rem({}), rem({ due_at: '2026-12-16T15:00:00Z' }), late, older,
    rem({ due_at: '2026-12-16T04:00:00Z', all_day: true }), // due today until the day ends
    rem({ due_at: '2026-12-17T04:00:00Z' }), rem({ due_at: '2026-12-23T04:00:00Z' }), rem({ due_at: '2026-12-24T04:00:00Z' }),
    rem({ due_at: '2026-12-15T04:00:00Z', completed_at: '2026-12-16T05:00:00Z' }),
    rem({ completed_at: '2026-12-15T05:00:00Z' }),
    rem({ parent_id: 'p', due_at: '2026-12-16T15:00:00Z' }), rem({ parent_id: 'p', completed_at: '2026-12-16T05:00:00Z' }), // subtasks
  ], now);
  assert.deepEqual(t.overdue.map((r) => r.id), [older.id, late.id]);
  assert.deepEqual([t.today.length, t.dueToday, t.later.length, t.soon, t.undated, t.done.length, t.total, t.weekDone], [2, 4, 3, 2, 1, 1, 5, 2]);
  assert.equal(t.open.length, t.dueToday + t.later.length + t.undated);
  assert.equal(t.open.at(-1)!.due_at, null);
  assert.equal(t.next!.due_at, '2026-12-16T15:00:00Z');
}));

test('an all-day reminder is overdue only from the next day', () => inZone('America/New_York', () => {
  const r = rem({ due_at: '2026-12-16T14:00:00Z', all_day: true });
  assert.equal(summary([r], new Date('2026-12-17T04:59:00Z')).overdue.length, 0);
  assert.equal(summary([r], new Date('2026-12-17T05:00:00Z')).overdue.length, 1);
}));

test('the same moment counts on the day it was where the person is', () => {
  const rs = [rem({ completed_at: '2026-12-15T20:30:00Z' })], now = new Date('2026-12-16T08:00:00Z');
  inZone('Asia/Karachi', () => { assert.deepEqual(counts(rs, now), [0, 0, 1, 0, 0, 0, 0]); assert.equal(summary(rs, now).done.length, 1); });
  inZone('UTC', () => { assert.deepEqual(counts(rs, now), [0, 1, 0, 0, 0, 0, 0]); assert.equal(summary(rs, now).done.length, 0); });
});

test('the week runs from Monday 00:00 to Sunday 24:00', () => inZone('Asia/Karachi', () => {
  const rs = ['2026-12-13T18:59:59Z', '2026-12-13T19:00:00Z', '2026-12-20T18:59:59Z', '2026-12-20T19:00:00Z'].map((completed_at) => rem({ completed_at }));
  for (const now of ['2026-12-13T19:00:00Z', '2026-12-16T07:00:00Z', '2026-12-20T18:59:00Z']) assert.deepEqual(counts(rs, new Date(now)), [1, 0, 0, 0, 0, 0, 1], now);
  assert.deepEqual(counts(rs, new Date('2026-12-20T19:00:00Z')), [1, 0, 0, 0, 0, 0, 0]);
  assert.equal(toDateInput(weekStart(new Date('2027-01-02T07:00:00Z'))), '2026-12-28');
}));

test('weeks with a clock change still have seven whole days', () => inZone('America/New_York', () => {
  // Clocks go forward on Sunday 14 March 2027 and back on Sunday 7 November 2027.
  for (const [now, first, last] of [['2027-03-14T16:00:00Z', '2027-03-08T05:00:00Z', '2027-03-15T03:59:00Z'], ['2027-11-07T16:00:00Z', '2027-11-01T04:00:00Z', '2027-11-08T04:59:00Z']]) {
    const week = doneByDay([rem({ completed_at: first }), rem({ completed_at: last })], new Date(now));
    assert.deepEqual(week.map((d) => d.count), [1, 0, 0, 0, 0, 0, 1]);
    assert.deepEqual(week.map((d) => d.day.getHours()), [0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(week.map((d) => d.ahead), [-6, -5, -4, -3, -2, -1, 0]);
  }
}));

test('repeating reminders show on the days they come back', () => inZone('America/New_York', () => {
  const tz = 'America/New_York';
  const on = (r: Reminder, day: string) => onDay([r], new Date(`${day}T12:00`), tz).map((x) => x.at.toISOString());
  const daily = rem({ due_at: '2027-03-12T14:00:00Z', repeat: { freq: 'daily' } });
  assert.deepEqual(on(daily, '2027-03-11'), []);
  assert.deepEqual(on(daily, '2027-03-13'), ['2027-03-13T14:00:00.000Z']);
  assert.deepEqual(on(daily, '2027-03-14'), ['2027-03-14T13:00:00.000Z']); // still 9:00 after the clock change
  const gym = rem({ due_at: '2027-03-01T23:00:00Z', repeat: { freq: 'weekly', days: [1, 4] } });
  assert.equal(on(gym, '2027-03-04').length, 1);
  assert.equal(on(gym, '2027-03-05').length, 0);
  const ends = rem({ due_at: '2027-03-01T14:00:00Z', repeat: { freq: 'daily', until: '2027-03-03' } });
  assert.equal(on(ends, '2027-03-03').length, 1);
  assert.equal(on(ends, '2027-03-04').length, 0);
  const midnight = rem({ due_at: '2027-03-01T05:00:00Z', repeat: { freq: 'daily' } });
  assert.equal(on(midnight, '2027-03-05').length, 1);
  assert.equal(on({ ...daily, completed_at: '2027-03-12T15:00:00Z' }, '2027-03-13').length, 0);
}));

test('a ticked repeating reminder counts once today and is coming up again', () => inZone('Asia/Karachi', () => {
  // What ticking leaves behind: the reminder on its next date, and a finished copy.
  const now = new Date('2026-12-16T07:00:00Z');
  const t = summary([rem({ due_at: '2026-12-17T04:00:00Z', repeat: { freq: 'daily' } }), rem({ due_at: '2026-12-16T04:00:00Z', completed_at: '2026-12-16T06:00:00Z' })], now);
  assert.deepEqual([t.dueToday, t.later.length, t.done.length, t.total], [0, 1, 1, 1]);
}));

test('quick add makes a to-do out of plain words', () => {
  const ctx = { tz: 'Asia/Karachi', now: new Date('2026-12-14T04:41:00Z'), lists: ['Groceries'] };
  assert.equal(asTodo(' buy milk ', ctx), 'Remind me to buy milk');
  for (const s of ['call mum at 6', 'add milk to groceries', "Ammi's birthday is 4 December"]) assert.equal(asTodo(s, ctx), s);
  assert.equal(asTodo('  ', ctx), '');
});
