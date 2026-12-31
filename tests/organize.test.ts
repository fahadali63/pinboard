import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessKind, KINDS } from '../shared/kinds.ts';
import { bestStreak, nextPlanned, plannedOn, streak, toggleDay } from '../shared/habits.ts';
import { TEMPLATES, templateDoc } from '../shared/templates.ts';
import { docToPlain } from '../shared/doc.ts';
import { ICONS } from '../src/components/icons.ts';

test('things are sorted by what they are about', () => {
  const cases: [string, string | null][] = [
    ['Groceries\n[ ] Milk\n[ ] Eggs\n[ ] Bread', 'shopping'], ['Buy a new phone case', 'shopping'], ['https://www.daraz.pk/products/some-thing-i123.html', 'shopping'],
    ['Karahi, the slow way\nStart with tomatoes, not onions. High heat, then patience.', 'recipe'], ['Banana bread\nIngredients\n3 bananas, 2 tbsp butter, flour. Bake 50 minutes', 'recipe'],
    ['Trip to Hunza\nLeave Friday. Two nights in Karimabad', 'travel'], ['Cafe Flo\nhttps://maps.app.goo.gl/abc123', 'travel'], ['https://www.google.com/maps/place/Lahore+Fort', 'travel'],
    ['K-Electric\nElectricity bill\nAmount due Rs. 8,450\nDue date 5 January', 'money'], ['Pay the electricity bill', 'money'], ['Studio budget\ndesk = 18500\nchairs = 4 x 7200', 'money'],
    ['How to build a table\nhttps://youtu.be/dQw4w9WgXcQ', 'watch'], ['Books to read\nPiranesi', 'watch'],
    ['Meeting notes\nAction items: send the proposal to the client', 'work'], ['Midterm exam on Tuesday, revise chapter 4', 'study'],
    ['Dentist', 'health'], ['Panadol 500 mg tablets twice a day, prescription from doctor', 'health'], ['Call the plumber about the kitchen leak', 'home'],
    ['Gift ideas for Zara\nLoves tea and tulips', 'people'], ['CNIC copy, date of expiry 2031', 'papers'], ['Ideas for the shop\nPaper samples in the window', 'idea'],
    ['Untitled', null], ['', null], ['asdf qwer', null], ['Call Bilal', null],
  ];
  for (const [t, want] of cases) assert.equal(guessKind(t, { list: t.includes('[ ]') }), want, t);
  for (const k of KINDS) assert.ok(k.icon in ICONS, `icon ${k.icon}`);
});

test('streaks count planned days only, and today does not break them', () => {
  const daily = { freq: 'daily' as const };
  assert.equal(streak(['2026-12-28', '2026-12-29', '2026-12-30'], daily, '2026-12-31'), 3);
  assert.equal(streak(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'], daily, '2026-12-31'), 4);
  assert.equal(streak(['2026-12-28', '2026-12-29'], daily, '2026-12-31'), 0);
  assert.equal(streak([], daily, '2026-12-31'), 0);
  // Friday and Monday are neighbours on weekdays. 1 January 2027 is a Friday.
  const work = { freq: 'weekdays' as const };
  assert.equal(streak(['2026-12-31', '2027-01-01', '2027-01-04'], work, '2027-01-04'), 3);
  assert.equal(streak(['2027-01-01'], work, '2027-01-03'), 1);
  const some = { freq: 'weekly' as const, days: [1, 4] };
  assert.equal(streak(['2026-12-28', '2026-12-31', '2027-01-04'], some, '2027-01-05'), 3);
  assert.equal(bestStreak(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11'], daily), 3);
  assert.equal(bestStreak([], daily), 0);
  assert.equal(plannedOn(some, '2026-12-29'), false);
  assert.equal(nextPlanned(work, '2027-01-01'), '2027-01-04');
  assert.deepEqual(toggleDay(toggleDay(undefined, '2027-01-01'), '2027-01-01'), []);
  // A clock change does not lose a day.
  assert.equal(streak(['2026-03-28', '2026-03-29', '2026-03-30'], daily, '2026-03-30'), 3);
});

test('every template makes a real note, and lands where it belongs', () => {
  for (const t of TEMPLATES) {
    const doc = templateDoc(t, new Date(2026, 11, 31));
    assert.equal(doc.content![0].type, 'heading');
    assert.ok(t.icon in ICONS, t.icon);
    assert.ok(!/##|undefined/.test(docToPlain(doc)), t.id);
    assert.ok(doc.content!.every((n) => n.type !== 'bulletList' || n.content!.length > 0));
  }
});
