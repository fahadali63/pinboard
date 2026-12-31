import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Goal, Reminder } from '../shared/types.ts';
import { clockText, reached, spent, spentText } from '../shared/goals.ts';
import { howItGoes, streak } from '../src/lib/progress.ts';
import { aboutMoney } from '../src/lib/askmoney.ts';

const now = new Date(2026, 0, 15, 12); // a Thursday
const done = (y: number, m: number, d: number, x: Partial<Reminder> = {}) => ({ id: `${y}${m}${d}${Math.random()}`, title: 'x', list_id: 'a', parent_id: null, due_at: null, all_day: false, completed_at: new Date(y, m - 1, d, 10).toISOString(), ...x }) as Reminder;

test('a goal counts by hand and from finished reminders', () => {
  const g: Goal = { id: 'g', title: 'Books', unit: 'books', money: false, target: 12, done: 2, step: 1, color: 'blue', created_at: '' };
  const r = [done(2026, 1, 1, { goal_id: 'g' }), done(2026, 1, 1, { goal_id: 'g', completed_at: null }), done(2026, 1, 1, { goal_id: 'other' }), done(2026, 1, 1, { goal_id: 'g', parent_id: 'p' })];
  assert.equal(reached(g, r), 3); assert.equal(reached({ ...g, done: 40000, step: 5000 }, r), 45000); assert.equal(reached({ ...g, done: -9 }, r), 0);
});
test('the clock goes on while it runs', () => {
  assert.equal(spent({ ms: 60e3, running: '2026-01-01T00:00:00Z' }, Date.parse('2026-01-01T00:02:00Z')), 180e3);
  assert.equal(spent({ ms: 60e3, running: '2026-01-01T00:05:00Z' }, Date.parse('2026-01-01T00:02:00Z')), 60e3, 'a clock that is ahead takes nothing away');
  assert.deepEqual([clockText(2832e3), spentText(80 * 60e3), spentText(20e3), spentText(120 * 60e3)], ['0:47:12', '1 h 20 min', 'Under a minute', '2 h']);
});
test('a week, a month and a year', () => {
  const r = [done(2026, 1, 15), done(2026, 1, 13), done(2026, 1, 13), done(2026, 1, 9), done(2026, 1, 8), done(2025, 12, 14), done(2025, 12, 20), done(2025, 1, 3), done(2026, 1, 14, { habit: true, completed_at: null, log: ['2026-01-14'] })];
  const w = howItGoes(r, 'week', now); assert.deepEqual([w.total, w.before, w.more, w.best, w.bars.length], [4, 1, 3, 4, 7]); assert.equal(w.bars[6].count, 1);
  const m = howItGoes(r, 'month', now); assert.deepEqual([m.total, m.before, m.bars.map((b) => b.count)], [5, 1, [0, 4, 1, 0]]);
  const y = howItGoes(r, 'year', now); assert.deepEqual([y.total, y.before, y.bars[0].count, y.bars.length], [5, 1, 5, 12]);
  assert.equal(streak(r, now), 3, 'a habit keeps the streak'); assert.equal(streak([], now), 0);
  assert.equal(howItGoes([done(2026, 1, 15, { due_at: new Date(2026, 0, 15, 9).toISOString() }), done(2026, 1, 15, { due_at: new Date(2026, 0, 15, 9).toISOString(), all_day: true })], 'week', now).onTime, 50);
  assert.equal(howItGoes([], 'month', new Date(2026, 2, 31)).total, 0);
});
test('questions about money are answered on the device', () => {
  const s = { people: [{ id: 'p', name: 'Bilal Khan', phone: null, created_at: '' }, { id: 'q', name: 'Sami', phone: null, created_at: '' }], entries: [{ id: 'e', person_id: 'p', amount: 4500, note: null, day: '2026-01-02', created_at: '' }, { id: 'f', person_id: 'q', amount: -1200, note: null, day: '2026-01-02', created_at: '' }],
    expenses: [['Petrol', 1200, 'Transport', '2026-01-15'], ['Chai', 500, 'Food', '2026-01-14'], ['Petrol', 1000, 'Transport', '2025-12-30']].map(([title, amount, category, day], i) => ({ id: String(i), title, amount, category, day, note: null, source: 'typed' as const, created_at: '' })) as never };
  const a = (q: string) => aboutMoney(q, '2026-01-15', s)?.a;
  assert.deepEqual([a('Who owes me money?'), a('how much does Bilal owe me'), a('What do I owe?'), a('How much did I spend this month?'), a('how much did i spend on petrol last month'), a('aaj ka kharcha'), a('spending on food this week')],
    ['Rs 4,500 is coming back to you.', 'Bilal Khan owes you Rs 4,500.', 'You owe Rs 1,200 in all.', 'Rs 1,700 this month.', 'Rs 1,000 on petrol last month.', 'Rs 1,200 today.', 'Rs 500 on food in the last 7 days.']);
  assert.equal(a("What's due this week?"), undefined); assert.equal(a('remind me to tell Bilal what he owes'), undefined);
});
