import { useEffect, useMemo, useState } from 'react';
import type { KeepDate } from '../../shared/types';
import { ADD_IDEAS, ALERT_PRESETS, EVENT_TYPES, GIFT_IDEAS, PARTNERS, SPECIAL_DAYS, TEMPLATES, TIPS, milestoneLabel, resolveDates, ruleDate, specialEnabled, whenLabel, type Alert, type Partner } from '../../shared/dates';
import { buildIcs } from '../../shared/ics';
import { createDate, deleteDate, go, saveDate, saveSettings, state, toast, useStore } from '../lib/store';
import { download, shareText } from '../lib/device';
import { clock, plural } from '../lib/format';
import { Banner, Field, Icon, IB, Link, openMenu, Pane, Ring, Row, Seg, Sheet, Switch, useWide } from './ui';
import { Sticker } from './art';
import { TopBar } from './Board';
import { useDays, ymdDate, type Coming } from './data';

const mon = (d: Date) => d.toLocaleDateString(undefined, { month: 'short' });
const full = (c: Coming) => ymdDate(c.occ).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const alertText = (a: Alert) => `${a.days === 0 ? 'On the day' : `${plural(a.days, 'day')} before`}, ${clock(a.time)}`;
const same = (a: Alert[], b: Alert[]) => JSON.stringify(a) === JSON.stringify(b);
const presetOf = (a: Alert[]) => Object.entries(ALERT_PRESETS).find(([, v]) => same(v, a))?.[0];

export function Dates({ root }: { root?: boolean }) {
  const { path } = useStore((s) => s.route);
  if (root) return <Home />;
  const [, page, arg] = path;
  if (page === 'ideas') return <Ideas />;
  if (page === 'messages') return <Messages />;
  if (page === 'setup') return <Setup />;
  if (page === 'day') return <Day id={arg} />;
  return <Home />;
}

function Home() {
  const wide = useWide();
  const days = useDays();
  const set = useStore((s) => !!s.profile.settings.dates);
  const [adding, setAdding] = useState<Partial<KeepDate> | null>(null);
  const [filter, setFilter] = useState<'all' | 'mine' | 'special'>('all');
  const next = days.find((d) => d.item.key) ?? days[0];
  const shown = days.filter((d) => filter === 'all' || d.item.kind === filter);
  const months = useMemo(() => { const m = new Map<string, Coming[]>(); for (const d of shown) { const k = ymdDate(d.occ).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); m.set(k, [...(m.get(k) ?? []), d]); } return [...m]; }, [shown]);
  const hero = next && <div className="dnext" style={wide ? { minHeight: 300 } : undefined}><div className="over row gap8"><Icon name="gift" size={15} />Next up</div><div className="big">{next.days === 0 ? 'Today' : next.days === 1 ? <>1<span className="serif">day</span></> : <>{next.days}<span className="serif">days</span></>}</div><div><div className="h3">{next.item.title}</div><div className="small">{full(next)}{milestoneLabel(next.item, next.occ) ? `. ${milestoneLabel(next.item, next.occ)}.` : ''}</div></div><div className="row gap8 wrap"><button className="btn ink sm" onClick={() => go('dates/ideas')}>Gift ideas</button><button className="btn sm" style={{ background: 'rgb(255 255 255 / .55)', color: '#141612' }} onClick={() => go('dates/messages')}>Write a message</button></div></div>;
  const filters = <div className="chips">{!wide && <button className="chip volt" onClick={() => setAdding({})}><Icon name="plus" size={17} />New date</button>}<button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All <span className="n">{days.length}</span></button><button className="chip" aria-pressed={filter === 'mine'} onClick={() => setFilter('mine')}>Mine</button><button className="chip" aria-pressed={filter === 'special'} onClick={() => setFilter('special')}>Special days</button>{!wide && <><button className="chip" onClick={() => go('dates/ideas')}>Ideas</button><button className="chip" onClick={() => go('dates/messages')}>Messages</button><button className="chip" onClick={() => go('dates/setup')}>Set up</button></>}</div>;
  const setup = !set && <button className="card row" onClick={() => go('dates/setup')} style={{ textAlign: 'left', width: '100%' }}><span className="tile brand"><Icon name="heart" size={18} /></span><span className="grow"><b style={{ fontWeight: 500, display: 'block' }}>Who do you celebrate?</b><span className="small muted">Adds days like Mother's Day or Eid, only the ones you want.</span></span><Icon name="chevron-right" size={18} /></button>;
  const rows = months.map(([m, v]) => <section key={m} className="col gap8"><h2 className="small muted" style={{ fontWeight: 600, padding: '6px 4px 0' }}>{m}</h2><div className="card rows" style={{ paddingBlock: 4 }}>{v.map((c) => <Row key={c.item.id} onClick={() => go(`dates/day/${c.item.id}`)} title={<span className="row"><span className="day" style={c === next ? { background: 'var(--volt)', color: '#0c0e0b' } : undefined}><i style={c === next ? { color: 'inherit' } : undefined}>{mon(ymdDate(c.occ))}</i><b>{c.occ.d}</b></span><span style={{ minWidth: 0 }}>{c.item.title}<span className="small muted" style={{ display: 'block', fontWeight: 400 }}>{c.item.kind === 'special' ? c.item.cat : EVENT_TYPES[(c.item.src as KeepDate).type]?.label ?? 'Date'}{milestoneLabel(c.item, c.occ) ? ` · ${milestoneLabel(c.item, c.occ)}` : ''}</span></span></span>} end={<span className="small muted" style={{ whiteSpace: 'nowrap' }}>{whenLabel(c.days)}</span>} />)}</div></section>);
  return (
    <div className="in">
      {wide ? <div className="phead"><div><h1 className="h-xl">Dates</h1><p>Birthdays and the days that matter, before they arrive.</p></div><div className="row gap8"><IB icon="settings" label="Set up Dates" onClick={() => go('dates/setup')} /><button className="btn volt" onClick={() => setAdding({})}><Icon name="plus" size={18} />New date</button></div></div>
        : <TopBar sub="The days that matter" title="Dates" />}
      {!days.length ? <div className="empty" style={{ flex: 1 }}><Sticker a="var(--p-peach)" b="var(--p-blue)" badge="gift" tone="volt" /><h2 className="h1 balance">Never miss a birthday again.</h2><p>Add one and Pinboard tells you a few days before, the evening before and on the day.</p><button className="btn volt" onClick={() => setAdding({})}>Add a birthday</button><button className="btn quiet" onClick={() => go('dates/setup')}>Set up special days</button></div>
        : wide ? <><div className="hero3" style={{ gridTemplateColumns: '1.1fr 1fr 1fr' }}>{hero}<Link to="dates/ideas" className="stat" ><span className="tile brand"><Icon name="gift" size={18} /></span><span><b className="h3">Ideas</b><span className="l" style={{ display: 'block', marginTop: 4 }}>{TIPS[new Date().getDate() % TIPS.length]}</span></span></Link><Link to="dates/messages" className="stat"><span className="tile brand"><Icon name="chat" size={18} /></span><span><b className="h3">Messages</b><span className="l" style={{ display: 'block', marginTop: 4 }}>Words to start from when a blank page is no help.</span></span></Link></div>{setup}{filters}<div className="grid2">{[0, 1].map((k) => <div key={k} className="col gap12">{rows.filter((_, i) => i % 2 === k)}</div>)}</div></>
          : <>{hero}{filters}<Pane>{setup}{rows}</Pane></>}
      {adding && <Edit init={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function Day({ id }: { id: string }) {
  const wide = useWide();
  const all = useDays();
  const c = all.find((d) => d.item.id === id);
  const mine = useStore((s) => s.dates.find((d) => d.id === id));
  const [edit, setEdit] = useState(false);
  const [notes, setNotes] = useState(mine?.notes ?? '');
  useEffect(() => { if (!mine && !c) go('dates', { replace: true }); }, [mine, c]);
  if (!mine && !c) return null;
  const when = c ? ymdDate(c.occ) : new Date(`${mine!.date}T12:00`);
  const alerts = c?.item.alerts ?? [];
  const born = mine?.know_year ? new Date(`${mine.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const cal = () => void download(new Blob([buildIcs({ name: 'Pinboard', host: 'pinboard', reminders: [], dates: mine ? [{ id, title: mine.title, type: mine.type, date: mine.date, yearly: mine.yearly }] : [{ id, title: c!.item.title, type: 'other', date: `${c!.occ.y}-${String(c!.occ.m).padStart(2, '0')}-${String(c!.occ.d).padStart(2, '0')}`, yearly: false }] })], { type: 'text/calendar' }), `${mine?.title ?? c!.item.title}.ics`);
  return (
    <div className="in">
      <div className="mhead"><IB icon="chevron-left" label="Back to Dates" tone={wide ? '' : 'soft'} onClick={() => go('dates')} /><span className="grow" />{mine && <><button className="btn sm" onClick={() => setEdit(true)}>Edit</button><IB icon="more" label="More" tone={wide ? '' : 'soft'} onClick={(e) => openMenu(e, [{ icon: 'calendar', label: 'Add to calendar', run: cal }, { icon: 'trash', label: 'Delete', danger: true, run: () => { go('dates', { replace: true }); deleteDate(id); } }])} /></>}</div>
      <div className={wide ? 'grid2' : 'col gap16'}>
        <div className="col gap16" style={{ alignItems: 'center', textAlign: 'center', padding: wide ? '30px 0' : 0 }}>
          <Ring value={c ? Math.max(0.03, 1 - c.days / 365) : 1} size={wide ? 240 : 196} stroke={16}><b className="num" style={{ fontSize: 54, lineHeight: '54px' }}>{c?.days ?? 0}</b><div className="serif" style={{ fontSize: 24, lineHeight: '26px' }}>{c?.days === 0 ? 'today' : c?.days === 1 ? 'day' : 'days'}</div></Ring>
          <h1 className="h1">{mine?.title ?? c!.item.title}</h1><p className="muted" style={{ marginTop: -8 }}>{when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {c && milestoneLabel(c.item, c.occ) && <span className="chip volt" style={{ background: 'var(--volt)', color: '#0c0e0b' }}><Icon name="gift" size={17} />{milestoneLabel(c.item, c.occ)}</span>}
        </div>
        <div className="col gap12">
          <div className="card rows" style={{ paddingBlock: 4 }}><Row icon="repeat" title="Every year" value={mine ? (mine.yearly ? 'On' : 'Off') : 'On'} /><Row icon="bell" title="Alerts" sub={alerts.map(alertText).join(' · ') || 'None'} />{born && <Row icon="calendar" title={mine!.type === 'birthday' ? 'Born' : 'First time'} value={born} />}</div>
          {mine ? <div className="idea paper-yellow" style={{ borderRadius: 28 }}><span className="over" style={{ color: 'inherit' }}>Gift hints and notes</span><textarea className="ta-n" style={{ color: 'inherit', minHeight: 72 }} aria-label="Gift hints and notes" placeholder="Write it down the moment they mention something." value={notes} onChange={(e) => { setNotes(e.target.value); saveDate(id, { notes: e.target.value || null }); }} /></div>
            : <div className="idea paper-yellow" style={{ borderRadius: 28 }}><span className="over" style={{ color: 'inherit' }}>An idea</span><p>{c!.item.idea}</p><p className="small">{c!.item.about}</p></div>}
          <div className="two"><button className="btn" onClick={cal}>Add to calendar</button><button className="btn volt" onClick={() => go('dates/messages')}>Write a message</button></div>
          {!mine && <button className="btn quiet" onClick={() => { const d = resolveDates(state().profile.settings), sid = id.slice(3); saveSettings({ dates: { ...d, disabledSpecial: [...new Set([...d.disabledSpecial, sid])], enabledSpecial: d.enabledSpecial.filter((x) => x !== sid) } }); go('dates', { replace: true }); toast(`${c!.item.title} is off.`, undefined, 'check'); }}>Turn this day off</button>}
        </div>
      </div>
      {edit && mine && <Edit init={mine} onClose={() => setEdit(false)} />}
    </div>
  );
}

function AlertPicker({ value, onChange }: { value: Alert[]; onChange: (a: Alert[]) => void }) {
  return <div className="col gap12"><Seg label="Alerts" value={presetOf(value) ?? ''} set={(v) => onChange(ALERT_PRESETS[v])} options={Object.keys(ALERT_PRESETS).map((k) => ({ v: k, l: k }))} />
    <div className="card rows" style={{ paddingBlock: 4 }}>{value.map((a, i) => <div key={i} className="item" style={{ minHeight: 52 }}><select className="input" style={{ minHeight: 42, padding: '4px 24px 4px 10px', fontSize: 15, backgroundPosition: 'right 6px center', backgroundColor: 'var(--surface-2)', flex: 1, minWidth: 0 }} aria-label="Days before" value={a.days} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, days: +e.target.value } : x)))}>{[0, 1, 2, 3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d ? `${plural(d, 'day')} before` : 'On the day'}</option>)}</select><input type="time" className="input" style={{ minHeight: 42, padding: '4px 8px', fontSize: 15, width: 130, background: 'var(--surface-2)' }} aria-label="At" value={a.time} onChange={(e) => e.target.value && onChange(value.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} /><IB icon="x" label="Remove alert" tone="bare" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))} /></div>)}
      {value.length < 6 && <button className="item muted" style={{ minHeight: 48 }} onClick={() => onChange([...value, { days: 1, time: '18:00' }])}><Icon name="plus" size={18} />Add an alert</button>}</div></div>;
}

function Edit({ init, onClose }: { init: Partial<KeepDate>; onClose: () => void }) {
  const st = resolveDates(useStore((s) => s.profile.settings));
  const [v, setV] = useState<Partial<KeepDate>>({ type: 'birthday', yearly: true, know_year: true, alerts: null, ...init });
  const [bad, setBad] = useState(false);
  const put = (p: Partial<KeepDate>) => { setV({ ...v, ...p }); setBad(false); };
  const save = () => {
    if (!v.title?.trim() || !v.date) { setBad(true); return; }
    const row = { title: v.title.trim(), type: v.type!, date: v.date, yearly: v.yearly!, know_year: v.know_year!, notes: v.notes ?? null, alerts: v.alerts ?? null };
    if (v.id) saveDate(v.id, row); else { createDate(row); toast('Saved to Dates.', undefined, 'check'); }
    onClose();
  };
  return (
    <Sheet onClose={onClose} head={<div className="mbar"><button className="btn sm" style={{ justifySelf: 'start' }} onClick={onClose}>Cancel</button><h2 className="h3">{v.id ? 'Edit date' : 'New date'}</h2><button className="btn volt sm" onClick={save}>Save</button></div>}>
      <Field label="What is it?" bad={bad && !v.title?.trim() ? 'Give it a name first.' : undefined}>{(id) => <input id={id} className="input" autoFocus={!v.id} placeholder={v.type === 'birthday' ? "Ayesha's birthday" : 'Our anniversary'} value={v.title ?? ''} onChange={(e) => put({ title: e.target.value })} />}</Field>
      <div className="chips wrap" style={{ flexWrap: 'wrap' }} role="group" aria-label="Kind">{Object.entries(EVENT_TYPES).map(([k, t]) => <button key={k} className="chip" aria-pressed={v.type === k} onClick={() => put({ type: k })}>{t.label}</button>)}</div>
      <Field label="Date" bad={bad && !v.date ? 'Pick the day.' : undefined} hint={v.type === 'birthday' && v.know_year ? 'Use the birth year to see how old they turn.' : undefined}>{(id) => <input id={id} type="date" className="input" value={v.date ?? ''} onChange={(e) => put({ date: e.target.value })} />}</Field>
      <div className="card rows" style={{ paddingBlock: 4 }}><div className="item"><span className="tx"><b>Every year</b></span><Switch on={!!v.yearly} set={(x) => put({ yearly: x })} label="Every year" /></div><div className="item"><span className="tx"><b>I know the year</b><span>Shows the age or the number of years</span></span><Switch on={!!v.know_year} set={(x) => put({ know_year: x })} label="I know the year" /></div></div>
      <div className="field"><span className="lab">Tell me</span><AlertPicker value={v.alerts ?? st.dateAlerts} onChange={(a) => put({ alerts: a })} /></div>
    </Sheet>
  );
}

const Head = ({ title, sub }: { title: string; sub?: string }) => { const wide = useWide(); return wide ? <div className="phead"><div className="row gap16"><IB icon="chevron-left" label="Back to Dates" onClick={() => go('dates')} /><div><h1 className="h-xl">{title}</h1>{sub && <p>{sub}</p>}</div></div></div> : <div className="mhead"><IB icon="chevron-left" label="Back to Dates" tone="soft" onClick={() => go('dates')} /><h1 className="h1 grow">{title}</h1></div>; };

function Ideas() {
  const wide = useWide();
  const st = resolveDates(useStore((s) => s.profile.settings));
  const [tab, setTab] = useState<'gifts' | 'add'>('gifts');
  const [cat, setCat] = useState('All');
  const [adding, setAdding] = useState<Partial<KeepDate> | null>(null);
  const cats = ['All', ...new Set(GIFT_IDEAS.map((g) => g.cat))];
  const P = ['yellow', 'peach', 'blue', 'lilac', 'green', 'sand'];
  const adds = ADD_IDEAS.filter((a) => !a.couple || st.partner !== 'none');
  return (
    <div className="in"><Head title="Ideas" sub="Gifts people keep, and dates worth adding." />
      <div style={{ maxWidth: 420 }}><Seg label="Ideas" value={tab} set={setTab} options={[{ v: 'gifts', l: 'Gift ideas' }, { v: 'add', l: 'Dates to add' }]} /></div>
      {tab === 'gifts' ? <><div className="chips">{cats.map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className={wide ? 'grid3' : 'two'}>{GIFT_IDEAS.filter((g) => cat === 'All' || g.cat === cat).map((g, i) => <button key={g.t} className={`idea paper-${P[i % P.length]}`} style={{ textAlign: 'left', justifyContent: 'space-between' }} onClick={async () => { await navigator.clipboard.writeText(`${g.t}: ${g.d}`); toast('Copied. Paste it into a date\'s notes.', undefined, 'check'); }}><span className="row" style={{ justifyContent: 'space-between' }}><span className="tile"><Icon name={g.cat === 'Experiences' ? 'star' : g.cat === 'Long distance' ? 'globe' : g.cat === 'Gifts' ? 'gift' : 'heart'} size={18} /></span><b className="small">{g.cost}</b></span><b className="h3">{g.t}</b><p>{g.d}</p></button>)}</div></>
        : <div className={wide ? 'grid2' : 'col gap8'}>{adds.map((a) => <div key={a.title} className="card row"><span className="grow"><b style={{ fontWeight: 500, display: 'block' }}>{a.title.replace('{name}', st.partnerName || 'Partner')}</b><span className="small muted">{a.why}</span></span><button className="chip sm" onClick={() => setAdding({ title: a.title.replace('{name}', st.partnerName || 'Partner'), type: a.type })}><Icon name="plus" size={15} />Add</button></div>)}</div>}
      {adding && <Edit init={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function Messages() {
  const wide = useWide();
  const st = resolveDates(useStore((s) => s.profile.settings));
  const me = useStore((s) => st.myName || (s.profile.display_name ?? '').split(' ')[0]);
  const next = useDays().find((d) => d.item.kind === 'mine');
  const [kind, setKind] = useState(() => { const t = (next?.item.src as KeepDate | undefined)?.type; return t && TEMPLATES[t] ? t : 'birthday'; });
  const guess = next?.item.title.match(/^(.+?)['’]s (birthday|anniversary)/i)?.[1] ?? st.partnerName;
  const [name, setName] = useState(guess);
  const [years, setYears] = useState('');
  const [mine, setMine] = useState<Record<string, string>>({});
  const fill = (b: string) => b.replaceAll('{name}', name.trim() || 'you').replaceAll('{me}', me).replaceAll('{years}', years.trim() ? plural(+years, 'year') : 'Every year').trim();
  const bodies = TEMPLATES[kind].bodies;
  const card = (b: string, i: number) => {
    const key = `${kind}${i}${name}${years}`, text = mine[key] ?? fill(b);
    return <article key={key} className={`msg ${i % 2 ? 'dark' : ''}`}><textarea aria-label={`Message ${i + 1}`} value={text} onChange={(e) => setMine({ ...mine, [key]: e.target.value })} /><div className="row gap8" style={{ marginTop: 14 }}><button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(text); toast('Copied.', undefined, 'check'); }}><Icon name="copy" size={16} />Copy</button><button className="btn volt sm" onClick={async () => { if (await shareText(TEMPLATES[kind].label, text) === 'copied') toast('Copied. Paste it into your chat.', undefined, 'check'); }}><Icon name="share" size={16} />Share</button></div></article>;
  };
  return (
    <div className="in"><Head title="Messages" sub="Pick one and change the words until it sounds like you." />
      <div className="chips">{Object.entries(TEMPLATES).map(([k, t]) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{t.label}</button>)}</div>
      <div className="two" style={{ maxWidth: 560 }}><Field label="To">{(id) => <input id={id} className="input" placeholder="Their name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>{bodies.some((b) => b.includes('{years}')) && <Field label="Years">{(id) => <input id={id} className="input" inputMode="numeric" placeholder="5" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, ''))} />}</Field>}</div>
      <div className={wide ? 'grid2' : 'col gap12'}>{bodies.map(card)}</div>
      {!wide && <p className="small muted center">Tap the words to change them.</p>}
    </div>
  );
}

function Setup() {
  const wide = useWide();
  const settings = useStore((s) => s.profile.settings);
  const st = resolveDates(settings);
  const put = (p: Partial<typeof st>) => saveSettings({ dates: { ...st, ...p } });
  const y = new Date().getFullYear();
  const toggle = (id: string, on: boolean) => put({ enabledSpecial: on ? [...st.enabledSpecial.filter((x) => x !== id), id] : st.enabledSpecial.filter((x) => x !== id), disabledSpecial: on ? st.disabledSpecial.filter((x) => x !== id) : [...st.disabledSpecial.filter((x) => x !== id), id] });
  const list = SPECIAL_DAYS.filter((s) => !s.for || s.for.includes(st.partner)).map((s) => ({ s, on: ruleDate(s.rule, y) })).sort((a, b) => a.on.m * 40 + a.on.d - b.on.m * 40 - b.on.d);
  return (
    <div className="in"><Head title="Set up Dates" sub="Choose who and what you celebrate. Everything else stays quiet." />
      <div className={wide ? 'grid2' : 'col gap16'}>
        <div className="col gap16">
          <div className="field"><span className="lab">Who do you celebrate with?</span><div className="chips" style={{ flexWrap: 'wrap' }}>{(Object.entries(PARTNERS) as [Partner, string][]).map(([k, l]) => <button key={k} className="chip" aria-pressed={!!settings.dates && st.partner === k} onClick={() => put({ partner: k })}>{k === 'none' ? 'Just me' : l}</button>)}</div></div>
          <div className="two">{st.partner !== 'none' && <Field label="Their name">{(id) => <input id={id} className="input" defaultValue={st.partnerName} onBlur={(e) => put({ partnerName: e.target.value.trim() })} />}</Field>}<Field label="Your name" hint="Signs your messages">{(id) => <input id={id} className="input" defaultValue={st.myName} onBlur={(e) => put({ myName: e.target.value.trim() })} />}</Field></div>
          <div className="field"><span className="lab">Alerts for special days</span><AlertPicker value={st.specialAlerts} onChange={(a) => put({ specialAlerts: a })} /></div>
        </div>
        <div className="field"><span className="lab">Special days</span><div className="card rows" style={{ paddingBlock: 4 }}>{list.map(({ s, on }) => <div key={s.id} className="item"><span className="day"><i>{mon(ymdDate(on))}</i><b>{on.d}</b></span><span className="tx"><b>{s.name}</b><span>{s.about}</span></span><Switch label={s.name} on={!!settings.dates && specialEnabled(s.id, s.for, st)} set={(v) => toggle(s.id, v)} /></div>)}</div>{list.some(({ s }) => s.rule.hijri) && <Banner tone="info">Eid follows the Umm al-Qura calendar. Where you live it can be a day later.</Banner>}</div>
      </div>
      {!wide && <button className="btn volt block" onClick={() => { if (!settings.dates) put({}); go('dates', { replace: true }); }}>Done</button>}
    </div>
  );
}
