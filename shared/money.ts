// Sums for Money: what was spent, and Khata, the book of who owes whom. A record only; it never moves real money.
// Balances are always added up from the entries, never stored. Days are 'YYYY-MM-DD'.

export type Person = { id: string; name: string; phone: string | null; created_at: string };
/** `amount` is above zero when I will get it, below zero when I have to pay it. */
export type Entry = { id: string; person_id: string; amount: number; note: string | null; day: string; created_at: string };
export type Expense = { id: string; title: string; amount: number; category: string; day: string; note: string | null; source: 'typed'; created_at: string };

export const MAX_AMOUNT = 100_000_000;
export const CATEGORIES = [
  { id: 'Food', icon: 'pot', color: 'peach' }, { id: 'Groceries', icon: 'bag', color: 'green' }, { id: 'Transport', icon: 'car', color: 'blue' }, { id: 'Bills', icon: 'zap', color: 'amber' }, { id: 'Shopping', icon: 'tag', color: 'lilac' },
  { id: 'Health', icon: 'heart', color: 'coral' }, { id: 'Education', icon: 'book', color: 'blue' }, { id: 'Gifts', icon: 'gift', color: 'lilac' }, { id: 'Travel', icon: 'pin-map', color: 'green' }, { id: 'Other', icon: 'wallet', color: 'ink' },
] as const;
export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
export const balanceOf = (entries: Entry[]) => sum(entries.map((e) => e.amount));
const inOrder = (a: { day: string; created_at: string }, b: { day: string; created_at: string }) => a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at);

/** What an entry was, from the balance before it. */
export const labelOf = (before: number, amount: number) => (amount > 0 ? (before < 0 ? 'Paid back' : 'Lent') : before > 0 ? 'Got back' : 'Borrowed');
/** Oldest first, each entry with its label and the balance after it. */
export function statement(entries: Entry[]) {
  let after = 0;
  return [...entries].sort(inOrder).map((entry) => { const label = labelOf(after, entry.amount); after += entry.amount; return { entry, label, after }; });
}
export type Account = { person: Person; balance: number; last: string | null };
export function khata(people: Person[], entries: Entry[]) {
  const by = new Map<string, Entry[]>();
  for (const e of entries) by.set(e.person_id, [...(by.get(e.person_id) ?? []), e]);
  const all = people.map((person): Account => { const mine = by.get(person.id) ?? []; return { person, balance: balanceOf(mine), last: mine.length ? [...mine].sort(inOrder).at(-1)!.day : null }; });
  const size = (a: Account, b: Account) => Math.abs(b.balance) - Math.abs(a.balance) || a.person.name.localeCompare(b.person.name);
  const get = all.filter((a) => a.balance > 0).sort(size), give = all.filter((a) => a.balance < 0).sort(size), settled = all.filter((a) => !a.balance).sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || size(a, b));
  return { get, give, settled, willGet: sum(get.map((a) => a.balance)), haveToPay: -sum(give.map((a) => a.balance)) };
}

/** '2026-12' a number of months away from the month of `day`. */
export function monthOf(day: string, away = 0) {
  const n = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + away;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}
/** One month: the total, each category, and what had been spent by the same day a month earlier. */
export function month(expenses: Expense[], ym: string, today: string) {
  const list = expenses.filter((e) => e.day.startsWith(ym)).sort((a, b) => inOrder(b, a));
  const before = monthOf(`${ym}-01`, -1);
  const until = ym === today.slice(0, 7) ? today.slice(8, 10) : '31';
  const last = expenses.filter((e) => e.day.startsWith(before));
  const of = (l: Expense[], c: string) => sum(l.filter((e) => e.category === c).map((e) => e.amount));
  return {
    list, total: sum(list.map((e) => e.amount)), lastTotal: sum(last.map((e) => e.amount)), lastByNow: sum(last.filter((e) => e.day.slice(8, 10) <= until).map((e) => e.amount)),
    categories: CATEGORIES.map((c) => ({ ...c, spent: of(list, c.id), last: of(last, c.id) })).filter((c) => c.spent || c.last).sort((a, b) => b.spent - a.spent || b.last - a.last),
  };
}
/** How a limit stands: fine, close (from 80%) or passed. */
export const limitState = (spent: number, limit?: number) => (!limit ? null : spent > limit ? 'over' as const : spent >= limit * 0.8 ? 'near' as const : 'ok' as const);
/** The things bought most often lately, to add again with one tap. */
export function oftenBought(expenses: Expense[], since: string, n = 6) {
  const by = new Map<string, { title: string; amount: number; category: string; times: number; last: string }>();
  for (const e of expenses) {
    if (e.day < since || !e.title) continue;
    const k = `${e.title.toLowerCase()}|${e.amount}`, x = by.get(k);
    if (x) { x.times++; if (e.day > x.last) x.last = e.day; } else by.set(k, { title: e.title, amount: e.amount, category: e.category, times: 1, last: e.day });
  }
  return [...by.values()].filter((x) => x.times > 1).sort((a, b) => b.times - a.times || b.last.localeCompare(a.last)).slice(0, n);
}
/** For a spreadsheet. A cell that starts like a formula is kept as text. */
export function toCsv(expenses: Expense[]) {
  const cell = (v: string | number) => { const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return `\uFEFF${[['Date', 'What', 'Category', 'Amount', 'Note'], ...[...expenses].sort(inOrder).map((e) => [e.day, e.title, e.category, e.amount, e.note ?? ''])].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
export const rs = (n: number) => `Rs ${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
