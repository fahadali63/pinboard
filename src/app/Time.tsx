// How long things take: one clock, and what it counted on each day.
import { useState } from 'react';
import type { TimeRow } from '../../shared/types';
import { clockText, spent, spentText } from '../../shared/goals';
import { deleteTime, pauseTimer, saveTime, startTimer, stopTimer, todayYmd, useStore } from '../lib/store';
import { relDay } from '../lib/format';
import { Bar } from './Board';
import { Bars, Empty, Head, Icon, IB, openMenu, prompt, urdu, useTick } from './ui';

const PAPER = ['lilac', 'blue', 'sand', 'green', 'yellow', 'peach'];
const sum = (l: TimeRow[]) => l.reduce((n, t) => n + spent(t), 0);
const order = (l: TimeRow[]) => [...l].sort((a, b) => Number(b.open) - Number(a.open) || b.created_at.localeCompare(a.created_at));

export function Time({ before }: { before?: boolean }) {
  const times = useStore((s) => s.times), now = times.find((t) => t.running) ?? times.find((t) => t.open);
  useTick(now?.running ? 1000 : 30e3);
  const today = todayYmd(), mine = order(times.filter((t) => t.day === today)), ms = now ? spent(now) : 0;
  const [text, setText] = useState('');
  const start = () => { if (!text.trim()) return; startTimer(text); setText(''); };
  if (before) {
    const days = [...new Set(times.map((t) => t.day))].filter((d) => d !== today).sort().reverse().slice(0, 60);
    return <div className="in thin"><Bar title="Before today" to="time" />{days.map((d) => { const l = order(times.filter((t) => t.day === d)); return <section key={d} className="col gap12"><Head title={relDay(new Date(`${d}T12:00`))} end={<span className="small b">{spentText(sum(l))}</span>} /><Rows list={l} /></section>; })}{!days.length && <Empty icon="history" title="Nothing before today"><p>Each day you use the clock is kept here.</p></Empty>}</div>;
  }
  return <div className="in thin"><Bar title="Time" to="dashboard" end={<IB icon="history" label="Before today" tone="bare" onClick={() => { location.hash = '#/time/before'; }} />} />
    {now ? <section className="hero clock" aria-label={`${now.title}, ${now.running ? 'running' : 'paused'}`}><span lang={urdu(now.title)}>{now.title}</span><b className="num" role="timer">{clockText(ms)}</b><Bars done={Math.floor((ms / 60e3) % 60 / 5)} of={12} /><div className="row gap12" style={{ justifyContent: 'center' }}><button className="btn white" onClick={() => pauseTimer(now)}>{now.running ? 'Pause' : 'Go on'}</button><button className="btn pin" onClick={() => stopTimer(now)}>Stop</button></div></section> : null}
    <form className="addbar" onSubmit={(e) => { e.preventDefault(); start(); }}><input aria-label="What are you working on?" placeholder={now ? 'Switch to something else' : 'What are you working on?'} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} /><IB icon="play" label="Start the clock" tone="pin" disabled={!text.trim()} onClick={start} /></form>
    {mine.length ? <><Head title="Today" end={<span className="small b">{spentText(sum(mine))}</span>} /><Rows list={mine} again /></> : <Empty icon="timer" title="Where does the day go?"><p>Name what you're doing and start the clock. It keeps counting with the app closed.</p></Empty>}
  </div>;
}
function Rows({ list, again }: { list: TimeRow[]; again?: boolean }) {
  const fix = async (t: TimeRow) => { const v = await prompt({ title: 'How many minutes?', text: t.title, value: String(Math.round(spent(t) / 60e3)), ok: 'Save' }); if (v && /^\d{1,4}$/.test(v.trim())) saveTime(t.id, { ms: Math.min(1440, Number(v)) * 60e3, running: null }); };
  const name = async (t: TimeRow) => { const v = await prompt({ title: 'What was it?', value: t.title }); if (v) saveTime(t.id, { title: v.slice(0, 200) }); };
  return <div className="group">{list.map((t, i) => <div key={t.id} className="item"><span className={`tile paper-${PAPER[i % PAPER.length]}`}><Icon name="timer" size={21} /></span><span className="tx"><b lang={urdu(t.title)}>{t.title}</b><span>{spentText(spent(t))}{t.running ? ', still going' : t.open ? ', paused' : ''}</span></span>{again && !t.running && <IB icon="play" label={`Go on with ${t.title}`} tone="bare" size="sm" onClick={() => startTimer(t.title, t.reminder_id)} />}<IB icon="more" label={`Options for ${t.title}`} tone="bare" size="sm" onClick={(e) => openMenu(e, [{ icon: 'pencil', label: 'Change the name', run: () => void name(t) }, { icon: 'clock', label: 'Change the time', run: () => void fix(t) }, 'line', { icon: 'trash', label: 'Delete', danger: true, run: () => deleteTime(t) }])} /></div>)}</div>;
}
