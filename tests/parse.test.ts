import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCapture } from '../shared/parse.ts';
import { inQuiet } from '../shared/quiet.ts';
import { latestDue } from '../shared/recur.ts';

// Monday 14 December 2026, 09:41 in Karachi
const ctx = { tz: 'Asia/Karachi', now: new Date('2026-12-14T04:41:00Z'), lists: ['Groceries', 'Work', 'Bills'], notes: ['Trip packing list'] };
const p = (s: string) => parseCapture(s, ctx);
const r = (s: string) => { const [a, ...more] = p(s); assert.equal(more.length, 0, s); return [a.type, a.title, a.due_local ?? null, a.all_day ?? null]; };

test('reads days and times', () => {
  assert.deepEqual(r('Remind me to bring onions tomorrow'), ['create_reminder', 'Bring onions', '2026-12-15T09:00', true]);
  assert.deepEqual(r('remind me to bring onions tomorrow at nine'), ['create_reminder', 'Bring onions', '2026-12-15T09:00', false]);
  assert.deepEqual(r('Call the bank at 3:30 pm'), ['create_reminder', 'Call the bank', '2026-12-14T15:30', false]);
  assert.deepEqual(r('call the bank at 5'), ['create_reminder', 'Call the bank', '2026-12-14T17:00', false]);
  assert.deepEqual(r('Take the bins out tonight'), ['create_reminder', 'Take the bins out', '2026-12-14T20:00', false]);
  assert.deepEqual(r('remind me in 2 hours to check the oven'), ['create_reminder', 'Check the oven', '2026-12-14T11:41', false]);
  assert.deepEqual(r('dentist on friday 11am'), ['create_reminder', 'Dentist', '2026-12-18T11:00', false]);
  assert.deepEqual(r('Submit the form by 4 January'), ['create_reminder', 'Submit the form', '2027-01-04T09:00', true]);
  assert.deepEqual(r('water plants at 8am'), ['create_reminder', 'Water plants', '2026-12-15T08:00', false]);
  assert.deepEqual(r('call Sana tomorrow evening'), ['create_reminder', 'Call Sana', '2026-12-15T18:00', false]);
  assert.deepEqual(r('remind me to stretch at nine in the evening'), ['create_reminder', 'Stretch', '2026-12-14T21:00', false]);
});

test('reads repeats', () => {
  const [rent] = p('Pay rent on the 1st every month at 10am');
  assert.deepEqual([rent.title, rent.due_local, rent.repeat_freq], ['Pay rent', '2027-01-01T10:00', 'monthly']);
  const [gym] = p('Gym every monday, wednesday and friday at 7pm');
  assert.deepEqual([gym.title, gym.due_local, gym.repeat_freq, gym.repeat_days], ['Gym', '2026-12-14T19:00', 'weekly', [1, 3, 5]]);
  const [pill] = p('remind me to take my pill every day at 8am');
  assert.deepEqual([pill.title, pill.due_local, pill.repeat_freq], ['Take my pill', '2026-12-15T08:00', 'daily']);
  const [w] = p('drink water every 2 hours');
  assert.deepEqual([w.title, w.repeat_freq, w.repeat_interval, w.due_local], ['Drink water', 'hourly', 2, '2026-12-14T11:00']);
});

test('lists, notes, dates and questions', () => {
  assert.deepEqual(p('Add milk, eggs and bread to groceries').map((a) => [a.type, a.title, a.list_name]), [['create_reminder', 'Milk', 'Groceries'], ['create_reminder', 'Eggs', 'Groceries'], ['create_reminder', 'Bread', 'Groceries']]);
  assert.deepEqual(p('add socks and a charger to my trip packing list'), [{ type: 'append_note', target: 'Trip packing list', checklist_items: ['Socks', 'Charger'] }]);
  assert.deepEqual(p('put torch, rope on camping'), [{ type: 'create_note', title: 'Camping', checklist_items: ['Torch', 'Rope'] }]);
  assert.deepEqual(p("Ammi's birthday is 4 December"), [{ type: 'add_date', title: "Ammi's birthday", date: '2000-12-04', know_year: false, date_type: 'birthday' }]);
  assert.deepEqual(p('Our anniversary is March 3, 2019')[0].date, '2019-03-03');
  assert.deepEqual(p("What's on today?"), [{ type: 'query_reminders', range: 'today' }]);
  assert.deepEqual(p('mark call the bank as done'), [{ type: 'complete_reminder', target: 'Call the bank' }]);
  assert.deepEqual(p('move gym to friday').map((a) => [a.target, a.due_local]), [['Gym', '2026-12-18T09:00']]);
  assert.deepEqual(p('The wifi password is on the fridge'), [{ type: 'create_note', title: 'The wifi password is on the fridge', body: null }]);
  const [u] = p('remind me to send the invoice tomorrow at 10am in work, urgent');
  assert.deepEqual([u.title, u.priority, u.list_name], ['Send the invoice', 3, 'Work']);
});

test('a time in the morning is in the morning', () => {
  assert.deepEqual(r('remind me at 7 in the morning to run'), ['create_reminder', 'Run', '2026-12-15T07:00', false]);
  assert.deepEqual(r('remind me to run at 6 tomorrow morning'), ['create_reminder', 'Run', '2026-12-15T06:00', false]);
  assert.deepEqual(r('run friday morning at six'), ['create_reminder', 'Run', '2026-12-18T06:00', false]);
  assert.deepEqual(p('run every morning at 6 tomorrow morning')[0].due_local, '2026-12-15T06:00');
  assert.deepEqual(r('run tomorrow at 6'), ['create_reminder', 'Run', '2026-12-15T18:00', false]);
  assert.deepEqual(r('call Ali at 7 in the evening'), ['create_reminder', 'Call Ali', '2026-12-14T19:00', false]);
});

test('every morning, evening or night can have its own time', () => {
  const e = (s: string) => { const [a] = p(s); return [a.title, a.due_local, a.repeat_freq, a.all_day]; };
  assert.deepEqual(e('take pills every morning at 8am'), ['Take pills', '2026-12-15T08:00', 'daily', false]);
  assert.deepEqual(e('take pills every morning at 7'), ['Take pills', '2026-12-15T07:00', 'daily', false]);
  assert.deepEqual(e('walk every evening at 7:30'), ['Walk', '2026-12-14T19:30', 'daily', false]);
  assert.deepEqual(e('lock up every night at 12'), ['Lock up', '2026-12-14T23:59', 'daily', false]);
  assert.deepEqual(e('feed the baby every night at 2'), ['Feed the baby', '2026-12-15T02:00', 'daily', false]);
  assert.deepEqual(e('take pills every morning'), ['Take pills', '2026-12-15T09:00', 'daily', false]);
  assert.deepEqual(e('walk every evening'), ['Walk', '2026-12-14T18:00', 'daily', false]);
});

test('a birthday on 29 February stays there', () => {
  assert.equal(p("Sara's birthday is 29 February")[0].date, '2000-02-29');
  assert.equal(p("Sara's birthday is February 29, 1996")[0].date, '1996-02-29');
  assert.equal(p("Sara's birthday is 29 February 1997")[0].date, '1997-02-28');
});

test('"today" is a day only as a whole word', () => {
  assert.deepEqual(p("Cook today's dinner"), [{ type: 'create_note', title: "Cook today's dinner", body: null }]);
  assert.deepEqual(r("cook today's dinner at 7pm"), ['create_reminder', "Cook today's dinner", '2026-12-14T19:00', false]);
  assert.deepEqual(r('today: call Ali'), ['create_reminder', 'Call Ali', '2026-12-14T09:00', true]);
  assert.deepEqual(r('call Ali this afternoon'), ['create_reminder', 'Call Ali', '2026-12-14T14:00', false]);
});

test('the 1st of every month leaves a clean title', () => {
  for (const s of ['pay rent on the 1st of every month', 'pay rent on the 1st of each month']) {
    const [a] = p(s);
    assert.deepEqual([a.title, a.due_local, a.repeat_freq], ['Pay rent', '2027-01-01T09:00', 'monthly'], s);
  }
});

test('12 tonight is the end of today', () => {
  assert.deepEqual(r('dentist tonight at 12'), ['create_reminder', 'Dentist', '2026-12-14T23:59', false]);
  assert.deepEqual(r('dentist tonight at 9'), ['create_reminder', 'Dentist', '2026-12-14T21:00', false]);
});

test('dates that do not exist are left as text', () => {
  for (const s of ['Call Ali 2026-13-45', 'Call Ali 2027-02-30']) assert.deepEqual(p(s), [{ type: 'create_note', title: s, body: null }]);
  assert.deepEqual(r('call Ali 2027-02-28'), ['create_reminder', 'Call Ali', '2027-02-28T09:00', true]);
});

test('ordinary words are not mistaken for days', () => {
  for (const s of ['He sat down and may march on', 'Sun cream and a mon ami card', 'Buy second hand chairs']) assert.equal(p(s)[0].type, 'create_note', s);
});

test('quiet hours and missed repeats', () => {
  const q = { on: true, from: '23:00', to: '07:00' };
  assert.equal(inQuiet(q, 'UTC', new Date('2026-01-01T23:30Z')), true);
  assert.equal(inQuiet(q, 'UTC', new Date('2026-01-01T07:00Z')), false);
  assert.equal(latestDue('2026-12-10T04:00:00Z', { freq: 'daily' }, 'UTC', new Date('2026-12-14T03:00Z')).toISOString(), '2026-12-13T04:00:00.000Z');
});

test('Urdu in English letters is read on the device', () => {
  assert.deepEqual(r('Kal 6 baje ammi ko call'), ['create_reminder', 'Call Ammi', '2026-12-15T18:00', false]);
  assert.deepEqual(r('kal subah 9 baje dentist'), ['create_reminder', 'Dentist', '2026-12-15T09:00', false]);
  assert.deepEqual(r('aaj raat 8 baje dawai'), ['create_reminder', 'Dawai', '2026-12-14T20:00', false]);
  assert.deepEqual(r('parson 5 baje meeting'), ['create_reminder', 'Meeting', '2026-12-16T17:00', false]);
  assert.deepEqual(r('kal bill jama karna hai'), ['create_reminder', 'Bill jama karna hai', '2026-12-15T09:00', true]);
  assert.deepEqual(r('jumma ko 2 baje bank jana'), ['create_reminder', 'Bank jana', '2026-12-18T14:00', false]);
  assert.equal(p('har roz 9 baje dawai')[0].repeat_freq, 'daily');
  // Yesterday, a name and ordinary words stay as they are.
  for (const s of ['Kal movie dekhi', 'Buy a peer review book', 'Sham and Kal are friends']) assert.deepEqual(p(s), [{ type: 'create_note', title: s, body: null }], s);
});
