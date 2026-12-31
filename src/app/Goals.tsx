// Things to reach: chapters, books, rupees. Ticking off a linked reminder moves the bar.
import { useState } from 'react';
import type { Goal } from '../../shared/types';
import { reached } from '../../shared/goals';
import { rs } from '../../shared/money';
import { addGoal, createReminder, deleteGoal, go, saveGoal, saveReminder, setReached, toast, useStore } from '../lib/store';
import { Bar } from './Board';
import { Item, openRem } from './Reminders';
import { Tickable } from './Dashboard';
import { Bars, Empty, Field, Head, Icon, IB, prompt, Row, Sheet, Switch, urdu, useWide } from './ui';

const COLORS = ['lilac', 'green', 'blue', 'yellow', 'peach'];
const TRY: [string, Partial<Goal>][] = [['Read 12 books', { target: 12, unit: 'books' }], ['Save Rs 60,000', { title: 'Save for a trip', target: 60000, money: true, step: 5000 }], ['Finish 6 chapters', { title: 'Finish the thesis', target: 6, unit: 'chapters' }]];
const num = (n: number) => n.toLocaleString('en-PK');
export const goalText = (g: Goal, n: number) => (g.money ? `${rs(n)} of ${num(g.target)}` : `${num(n)} of ${num(g.target)}${g.unit ? ` ${g.unit}` : ''}`);
const Way = ({ g, n }: { g: Goal; n: number }) => { const small = g.target <= 12 && Number.isInteger(g.target); return <Bars done={small ? Math.floor(n) : Math.round((Math.min(n, g.target) / g.target) * 10)} of={small ? g.target : 10} />; };

export function Goals() {
  const goals = [...useStore((s) => s.goals)].sort((a, b) => a.created_at.localeCompare(b.created_at)), reminders = useStore((s) => s.reminders), wide = useWide();
  const [add, setAdd] = useState<Partial<Goal> | null>(null);
  return <div className="in thin"><Bar title="Goals" to="dashboard" end={!!goals.length && (wide ? <button className="btn pin" onClick={() => setAdd({})}><Icon name="plus" />New goal</button> : <IB icon="plus" label="New goal" tone="bare" onClick={() => setAdd({})} />)} />
    {goals.map((g) => { const n = reached(g, reminders); return <button key={g.id} className={`goal paper-${g.color}`} onClick={() => go(`goals/${g.id}`)}><span className="row"><b className="h-t grow" lang={urdu(g.title)}>{g.title}</b><Icon name={n >= g.target ? 'circle-check' : 'chevron-right'} size={20} /></span><Way g={g} n={n} /><span className="small">{n >= g.target ? `Reached. ${goalText(g, n)}` : goalText(g, n)}</span></button>; })}
    {goals.length ? <p className="small muted">Finish a linked reminder and the bar moves by itself.</p>
      : <Empty icon="flag" title="What are you working towards?"><p>Give it a number, and watch it fill up.</p><div className="chips many" style={{ justifyContent: 'center' }}>{TRY.map(([l, g]) => <button key={l} className="chip" onClick={() => setAdd({ title: l, ...g })}>{l}</button>)}</div><button className="btn pin" onClick={() => setAdd({})}><Icon name="plus" />New goal</button></Empty>}
    {add && <Edit g={add} onClose={() => setAdd(null)} />}</div>;
}

export function GoalPage({ id }: { id: string }) {
  const g = useStore((s) => s.goals.find((x) => x.id === id)), reminders = useStore((s) => s.reminders);
  const [edit, setEdit] = useState(false), [link, setLink] = useState(false);
  if (!g) return <div className="in"><Empty icon="flag" title="That goal isn't here"><button className="btn ink" onClick={() => go('goals')}>See your goals</button></Empty></div>;
  const n = reached(g, reminders), linked = reminders.filter((r) => r.goal_id === id && !r.parent_id), open = linked.filter((r) => !r.completed_at), done = linked.filter((r) => r.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const type = async () => { const v = await prompt({ title: 'Where are you now?', text: goalText(g, n), value: String(n), ok: 'Set it' }); const x = Number((v ?? '').replace(/[^\d.]/g, '')); if (v !== null && v.match(/\d/)) setReached(g, Math.min(1e9, x)); };
  const step = (by: number) => { const to = Math.max(0, n + by); setReached(g, to); if (n < g.target && to >= g.target) toast(`${g.title}: reached.`, { label: 'Undo', run: () => setReached(g, n) }, 'check'); };
  return <div className="in thin"><Bar title={g.title} to="goals" end={<IB icon="pencil" label="Edit goal" tone="bare" onClick={() => setEdit(true)} />} />
    <section className={`goal big paper-${g.color}`}><b className="num">{g.money ? rs(n) : num(n)}</b><Way g={g} n={n} /><span>{n >= g.target ? 'Reached.' : `${g.money ? rs(g.target - n) : num(Math.round((g.target - n) * 100) / 100)} to go, of ${num(g.target)}${g.unit && !g.money ? ` ${g.unit}` : ''}`}</span>
      <div className="row gap8"><button className="btn sm" aria-label={`Take away ${num(g.step)}`} onClick={() => step(-g.step)}><Icon name="minus" size={18} /></button><button className="btn ink sm grow" onClick={() => step(g.step)}><Icon name="plus" size={18} />{g.money ? rs(g.step) : g.step === 1 ? 'One more' : `${num(g.step)} more`}</button><button className="btn sm" onClick={() => void type()}>Type it</button></div></section>
    <Head title="What moves it" end={<button className="more" onClick={() => setLink(true)}>Link a reminder</button>} />
    {open.length ? <Tickable>{open.map((r) => <Item key={r.id} r={r} />)}</Tickable> : <p className="card muted">Link a reminder, and ticking it off adds {g.money ? rs(g.step) : num(g.step)}.</p>}
    <button className="btn" onClick={() => { const r = createReminder({ goal_id: id }); openRem(r.id); }}><Icon name="plus" />New reminder for this</button>
    {!!done.length && <><Head title="Done" /><Tickable>{done.slice(0, 30).map((r) => <Item key={r.id} r={r} />)}</Tickable></>}
    {edit && <Edit g={g} onClose={() => setEdit(false)} />}
    {link && <Sheet className="small" title="Which reminder?" onClose={() => setLink(false)}><div className="group">{reminders.filter((r) => !r.completed_at && !r.parent_id && !r.habit && r.title && r.goal_id !== id).slice(0, 60).map((r) => <Row key={r.id} icon="check" title={r.title} onClick={() => { saveReminder(r.id, { goal_id: id }); setLink(false); }} end={<Icon name="link" size={18} />} />)}</div></Sheet>}
  </div>;
}

function Edit({ g, onClose }: { g: Partial<Goal>; onClose: () => void }) {
  const made = !!g.id, count = useStore((s) => s.goals.length);
  const [title, setTitle] = useState(g.title ?? ''), [unit, setUnit] = useState(g.unit ?? ''), [money, setMoney] = useState(!!g.money), [target, setTarget] = useState(g.target ? String(g.target) : ''), [step, setStep] = useState(String(g.step ?? (g.money ? 1000 : 1))), [color, setColor] = useState(g.color ?? COLORS[count % COLORS.length]);
  const n = Number(target.replace(/,/g, '')), by = Number(step.replace(/,/g, '')) || 1, ok = !!title.trim() && n > 0 && n <= 1e9 && by > 0;
  const save = () => { if (!ok) return; const x = { title: title.trim(), unit: unit.trim(), money, target: n, step: by, color }; onClose(); if (g.id) saveGoal(g.id, x); else go(`goals/${addGoal({ ...x, done: 0 })}`); };
  return <Sheet className="small" title={made ? 'Edit goal' : 'New goal'} onClose={onClose}>
    <Field label="What do you want to reach?">{(id) => <input id={id} className="input" autoFocus={!made && !title} data-focus={!made && !title || undefined} value={title} maxLength={120} placeholder="Finish the thesis" onChange={(e) => setTitle(e.target.value)} />}</Field>
    <div className="group"><div className="item"><Icon name="wallet" size={22} /><span className="tx"><b>It's an amount of money</b></span><Switch on={money} set={(v) => { setMoney(v); if (step === '1' || step === '1000') setStep(v ? '1000' : '1'); }} label="It's an amount of money" /></div></div>
    <div className="two"><Field label={money ? 'How much, in Rs' : 'How many'}>{(id) => <input id={id} className="input" inputMode="decimal" value={target} placeholder={money ? '60000' : '6'} onChange={(e) => setTarget(e.target.value.replace(/[^\d.,]/g, ''))} />}</Field>
      {money ? null : <Field label="Of what">{(id) => <input id={id} className="input" value={unit} maxLength={30} placeholder="chapters" onChange={(e) => setUnit(e.target.value)} />}</Field>}{money && <Field label="Added each time">{(id) => <input id={id} className="input" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value.replace(/[^\d.,]/g, ''))} />}</Field>}</div>
    {!money && <Field label="Each reminder you finish adds">{(id) => <input id={id} className="input" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value.replace(/[^\d.,]/g, ''))} />}</Field>}
    <div className="papers" role="group" aria-label="Colour">{COLORS.map((c) => <button key={c} className={`paper-${c}`} aria-label={c[0].toUpperCase() + c.slice(1)} aria-pressed={color === c} onClick={() => setColor(c)} />)}</div>
    <button className="btn pin" disabled={!ok} onClick={save}>{made ? 'Save changes' : 'Pin it'}</button>
    {made && <button className="btn danger-soft" onClick={() => { onClose(); go('goals', { replace: true }); deleteGoal(g as Goal); }}>Delete goal</button>}</Sheet>;
}
