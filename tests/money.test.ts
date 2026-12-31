import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryOf, CATEGORIES, khata, limitState, month, monthOf, oftenBought, statement, toCsv, type Entry, type Expense } from '../shared/money.ts';
import { parseExpenses } from '../shared/quick.ts';
import { ICONS } from '../src/components/icons.ts';

const bilal = { id: 'b', name: 'Bilal', phone: null, created_at: 'x' }, zara = { id: 'z', name: 'Zara', phone: null, created_at: 'x' };
const e = (id: string, amount: number, day = '2026-12-01', person_id = 'b'): Entry => ({ id, person_id, amount, note: null, day, created_at: id });

test('khata: balances and labels work themselves out', () => {
  const four = [e('1', 5000), e('2', -2000), e('3', 1000), e('4', -6000)];
  assert.deepEqual(statement(four).map((s) => [s.label, s.after]), [['Lent', 5000], ['Got back', 3000], ['Lent', 4000], ['Got back', -2000]]);
  assert.deepEqual(khata([bilal], four.slice(0, 3)).get.map((a) => [a.person.name, a.balance]), [['Bilal', 4000]]);
  const k = khata([bilal, zara], [...four, e('5', 700, '2026-12-02', 'z')]);
  assert.deepEqual([k.get.map((a) => a.person.name), k.give.map((a) => a.person.name), k.willGet, k.haveToPay], [['Zara'], ['Bilal'], 700, 2000]);
  assert.deepEqual(statement([e('1', -500), e('2', 200), e('3', 300)]).map((s) => s.label), ['Borrowed', 'Paid back', 'Paid back']);
  // Back-dating and removing correct everything after
  assert.deepEqual(statement([...four, e('5', 100, '2026-11-01')]).map((s) => s.after), [100, 5100, 3100, 4100, -1900]);
  assert.deepEqual(statement(four.filter((x) => x.id !== '2')).map((s) => s.after), [5000, 6000, 0]);
  assert.equal(khata([bilal], []).settled.length, 1);
});

test('a sentence becomes expenses, in several languages', () => {
  const p = (t: string) => parseExpenses(t).map((x) => [x.title, x.amount, x.category, x.ago]);
  assert.deepEqual(p('500 chai aur 1200 petrol kal'), [['Chai', 500, 'Food', 0], ['Petrol', 1200, 'Transport', 1]]);
  assert.deepEqual(parseExpenses('teen hazar paanch sau doctor').map((x) => [x.amount, x.category]), [[3500, 'Health']]);
  assert.deepEqual(parseExpenses('۵۰۰ روپے کی چائے اور ۲۰۰ رکشہ').map((x) => [x.amount, x.category]), [[500, 'Food'], [200, 'Transport']]);
  assert.deepEqual(parseExpenses('2 roti 60').map((x) => x.amount), [60]);
  assert.deepEqual(p('Rs. 2,500 groceries at Imtiaz'), [['Groceries at Imtiaz', 2500, 'Groceries', 0]]);
  assert.deepEqual(parseExpenses('1.5k shoes').map((x) => [x.amount, x.category]), [[1500, 'Shopping']]);
  for (const none of ['', 'chai with Bilal', 'hello', 'constructor toString']) assert.deepEqual(parseExpenses(none), [], none);
  assert.ok(parseExpenses(Array(30).fill('100 tea').join(', ')).length <= 10);
});

test('months, limits, often bought and the spreadsheet', () => {
  const x = (id: string, title: string, amount: number, category: string, day: string): Expense => ({ id, title, amount, category, day, note: null, source: 'typed', created_at: id });
  const all = [x('1', 'Chai', 100, 'Food', '2026-12-05'), x('2', 'chai', 100, 'Food', '2026-12-20'), x('3', 'Petrol', 2000, 'Transport', '2026-12-28'), x('4', 'Rent', 9000, 'Bills', '2027-01-02'), x('5', 'Chai', 100, 'Food', '2027-01-03')];
  const jan = month(all, '2027-01', '2027-01-06');
  assert.deepEqual([jan.total, jan.lastTotal, jan.lastByNow, jan.categories.map((c) => c.id)], [9100, 2200, 100, ['Bills', 'Food', 'Transport']]);
  assert.equal(monthOf('2027-01-15', -1), '2026-12'); assert.equal(monthOf('2026-12-01', 1), '2027-01');
  assert.deepEqual([limitState(79, 100), limitState(80, 100), limitState(100, 100), limitState(101, 100), limitState(5)], ['ok', 'near', 'near', 'over', null]);
  assert.deepEqual(oftenBought(all, '2026-12-01').map((o) => [o.title, o.times]), [['Chai', 3]]);
  const csv = toCsv([x('9', '=HYPERLINK("x")', 5, 'Food', '2026-12-01')]);
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'), csv);
  for (const c of CATEGORIES) assert.ok(c.icon in ICONS, c.icon);
  assert.equal(categoryOf('nope').id, 'Other');
});
