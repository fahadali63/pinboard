import { useState } from 'react';
import { howItGoes, type Period } from '../lib/progress';
import { listColor, plural } from '../lib/format';
import { openCapture, useStore } from '../lib/store';
import { Bar } from './Board';
import { Empty, Head, Icon, Row, useTick, useWide } from './ui';

const WORDS: Record<Period, { chip: string; done: string; was: string }> = { week: { chip: 'This week', done: 'in 7 days', was: 'the week before' }, month: { chip: 'This month', done: 'this month', was: 'last month by now' }, year: { chip: 'This year', done: 'this year', was: 'last year by now' } };

export function Progress() {
  const reminders = useStore((s) => s.reminders), lists = useStore((s) => s.lists);
  const [p, setP] = useState<Period>('week');
  const wide = useWide();
  useTick(60e3);
  const x = howItGoes(reminders, p), w = WORDS[p], max = Math.max(1, ...x.bars.map((b) => b.count));
  const than = !x.before ? '' : x.more > 0 ? `${x.more} more than ${w.was}.` : x.more < 0 ? `${-x.more} fewer than ${w.was}.` : `The same as ${w.was}.`;
  const top = x.best >= 0 ? `${x.bars[x.best].name} was your best ${p === 'week' ? 'day' : p === 'month' ? 'week' : 'month'}.` : '';
  return <div className="in"><Bar title="How it's going" to="dashboard" />
    <div className="chips" role="group" aria-label="Show">{(['week', 'month', 'year'] as const).map((k) => <button key={k} className="chip" aria-pressed={p === k} onClick={() => setP(k)}>{WORDS[k].chip}</button>)}</div>
    {!x.total ? <Empty icon="activity" title={`Nothing done ${w.done} yet`}><p>Tick something off and it shows up here.</p><button className="btn pin" onClick={() => openCapture()}><Icon name="plus" />Add something to do</button></Empty> : <div className={wide ? 'grid2' : 'col gap16'}>
      <section className="card big col gap16"><div><h2 className="h-m">{x.total} done {w.done}</h2><p className="small muted">{[than, top].filter(Boolean).join(' ')}</p></div>
        <ol className="chart">{x.bars.map((b, i) => <li key={i} className={`${i === x.best ? 'on' : ''} ${b.count ? 'has' : ''}`}><span className="sr">{b.name}: {b.count} done</span><span className="col" aria-hidden="true">{b.count > 0 && <b>{b.count}</b>}<i style={{ height: `${(b.count / max) * 96}px` }} /></span><span aria-hidden="true">{b.label}</span></li>)}</ol></section>
      <div className="col gap16"><div className="stats"><div className="stat paper-green"><b className="num">{x.onTime === null ? '–' : `${x.onTime}%`}</b><span className="l">On time</span></div><div className="stat paper-lilac"><b className="num">{x.streak}</b><span className="l">Day streak</span></div></div>
        <Head title="Where it goes" /><div className="group">{x.lists.slice(0, 8).map(([id, n]) => { const l = lists.find((y) => y.id === id); return <Row key={id ?? ''} lead={<span className="tile" style={{ background: listColor(l?.color ?? 'blue'), color: '#111113' }}><Icon name={l?.shared ? 'users' : 'list'} size={21} /></span>} title={l?.name ?? 'No list'} sub={`${n} done`} to={l ? `reminders/list/${l.id}` : undefined} />; })}</div>
        <p className="small muted">Counted from {plural(x.total, 'reminder')} you ticked off. Habits only count towards the streak.</p></div></div>}
  </div>;
}
