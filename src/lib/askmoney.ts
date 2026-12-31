// Questions about spending and Khata. They are answered here and never sent anywhere.
import { CATEGORIES, khata, monthOf, rs, type Entry, type Expense, type Person } from '../../shared/money.ts';

export type MoneyAnswer = { a: string; lines?: { text: string; detail: string; open?: string }[] };
const SPENT = /\b(spen[dt]|spending|expenses?|kharch\w*)\b/i, OWE = /\b(owes?|owed|khata|udhaar|udhar|qarz|lent|borrowed)\b/i;

export function aboutMoney(q: string, today: string, s: { people: Person[]; entries: Entry[]; expenses: Expense[] }): MoneyAnswer | null {
  if (/\b(remind|note that|add|yaad)\b/i.test(q)) return null;
  const words: string[] = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (OWE.test(q)) {
    const k = khata(s.people, s.entries), who = [...k.get, ...k.give, ...k.settled].find((a) => a.person.name.toLowerCase().split(/\s+/).some((n) => n.length > 1 && words.includes(n)));
    const open = (id: string) => `money/khata/${id}`;
    if (who) return { a: who.balance > 0 ? `${who.person.name} owes you ${rs(who.balance)}.` : who.balance < 0 ? `You owe ${who.person.name} ${rs(who.balance)}.` : `You and ${who.person.name} are all square.`, lines: [{ text: who.person.name, detail: who.balance ? rs(who.balance) : 'All square', open: open(who.person.id) }] };
    const mine = /\b(do|should|must)?\s*i\s+owe\b/i.test(q), list = mine ? k.give : k.get;
    return { a: list.length ? (mine ? `You owe ${rs(k.haveToPay)} in all.` : `${rs(k.willGet)} is coming back to you.`) : mine ? 'You owe nobody.' : 'Nobody owes you anything.', lines: list.slice(0, 6).map((a) => ({ text: a.person.name, detail: rs(a.balance), open: open(a.person.id) })) };
  }
  if (!SPENT.test(q)) return null;
  const back = (n: number) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const [name, fits] = /\btoday\b|\baaj\b/i.test(q) ? ['today', (d: string) => d === today] as const
    : /\byesterday\b|\bkal\b/i.test(q) ? ['yesterday', (d: string) => d === back(1)] as const
      : /\bweek\b|\bhaft\w*/i.test(q) ? ['in the last 7 days', (d: string) => d > back(7) && d <= today] as const
        : /\blast month\b|\bpichl\w* mah\w*/i.test(q) ? ['last month', (d: string) => d.startsWith(monthOf(today, -1))] as const
          : /\byear\b|\bsaal\b/i.test(q) ? ['this year', (d: string) => d.startsWith(today.slice(0, 4))] as const : ['this month', (d: string) => d.startsWith(today.slice(0, 7))] as const;
  const cat = CATEGORIES.find((c) => words.includes(c.id.toLowerCase())), inTime = s.expenses.filter((e) => fits(e.day));
  // "on petrol": something bought, when it is not a whole kind of spending.
  const thing = cat ? undefined : words.filter((w) => w.length > 2).find((w) => s.expenses.some((e) => e.title.toLowerCase().split(/\s+/).includes(w)));
  const list = inTime.filter((e) => (cat ? e.category === cat.id : !thing || e.title.toLowerCase().split(/\s+/).includes(thing)));
  const total = list.reduce((n, e) => n + e.amount, 0), on = cat ? ` on ${cat.id.toLowerCase()}` : thing ? ` on ${thing}` : '';
  if (!total) return { a: `Nothing${on} ${name}.` };
  const by = new Map<string, number>();
  for (const e of list) { const k = cat || thing ? e.title || e.category : e.category; by.set(k, (by.get(k) ?? 0) + e.amount); }
  return { a: `${rs(total)}${on} ${name}.`, lines: [...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([text, n]) => ({ text, detail: rs(n), open: 'money' })) };
}
