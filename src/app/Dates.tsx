import { useEffect, useState } from 'react';
import type { KeepDate } from '../../shared/types';
import { ADD_IDEAS, ALERT_PRESETS, EVENT_TYPES, GIFT_IDEAS, PARTNERS, SPECIAL_DAYS, TEMPLATES, TIPS, milestoneLabel, resolveDates, ruleDate, specialEnabled, whenLabel, type Alert, type Partner } from '../../shared/dates';
import { buildIcs } from '../../shared/ics';
import { createDate, deleteDate, go, saveDate, saveSettings, state, toast, useStore } from '../lib/store';
import { download, shareText } from '../lib/device';
import { clock, plural } from '../lib/format';
import { Empty, Field, Head, Headline, Icon, IB, openMenu, Pane, Row, Seg, Sheet, Switch, useWide } from './ui';
import type { IconName } from './art';
import { Pic } from './avatar';
import { Bar, TopBar, WideHead } from './Board';
import { useDays, ymdDate, type Coming } from './data';

const full = (c: Coming) => ymdDate(c.occ).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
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

const when = (c: Coming) => ymdDate(c.occ).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
/** "Ayesha" from "Ayesha's birthday", or the whole name of the day. */
const whose = (title: string) => title.match(/^(.+?)['’]s\b/)?.[1] ?? null;
const DAY_ICON: [RegExp, IconName, string][] = [[/eid|ramadan|ashura|milad/i, 'moon', 'green'], [/mother|father|valentine|women|parents|partner/i, 'heart', 'peach'], [/diwali|holi|easter/i, 'today', 'yellow'], [/christmas|gift/i, 'gift', 'blue']];
const Face = ({ c, size = 44 }: { c: Coming; size?: number }) => { if (c.item.kind === 'mine') return <Pic name={c.item.title} size={size} />; const [, icon, paper] = DAY_ICON.find(([x]) => x.test(c.item.title)) ?? DAY_ICON[3]; return <span className={`tile paper-${paper}`} style={{ width: size, height: size, color: 'var(--text)', background: 'var(--paper)' }}><Icon name={icon} size={size * 0.48} /></span>; };
const far = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 21 ? plural(n, 'day') : n < 70 ? `${Math.round(n / 7)} weeks` : plural(Math.round(n / 30.4), 'month'));

function Home() {
  const wide = useWide();
  const days = useDays();
  const set = useStore((s) => !!s.profile.settings.dates);
  const [adding, setAdding] = useState<Partial<KeepDate> | null>(null);
  const [filter, setFilter] = useState<'all' | 'mine' | 'special'>('all');
  const next = days.find((d) => d.item.key) ?? days[0];
  const shown = days.filter((d) => filter === 'all' || d.item.kind === filter);
  const [a, b] = !next ? ['No dates', 'to remember yet.'] : [next.days === 0 ? 'Today' : next.days === 1 ? '1 day' : `${next.days} days`, next.days === 0 ? `is ${next.item.title}.` : `to ${next.item.kind === 'mine' && whose(next.item.title) ? `${whose(next.item.title)}'s day` : next.item.title}.`];
  const hint = next && (next.item.kind === 'mine' ? (next.item.src as KeepDate).notes : next.item.idea);
  const turns = next && /^Turns/.test(milestoneLabel(next.item, next.occ) ?? '') ? milestoneLabel(next.item, next.occ)! : '';
  const hero = next && <section className="hero" aria-label="Next date"><button className="row words" onClick={() => go(`dates/day/${next.item.id}`)}><Face c={next} size={52} /><span className="grow"><span className="over">{full(next)}{next.days > 1 ? `, in ${next.days} days` : next.days === 1 ? ', tomorrow' : ', today'}</span><span className="h-m">{turns ? `${whose(next.item.title) ?? next.item.title} ${turns.toLowerCase()}` : next.item.title}</span></span></button>
    {(turns ? hint : milestoneLabel(next.item, next.occ) || hint) && <p className="extra">{[!turns && milestoneLabel(next.item, next.occ), hint].filter(Boolean).join('. ')}</p>}
    <div className="two"><button className="btn pin" onClick={() => go('dates/messages')}>Write a message</button><button className="btn white" onClick={() => go('dates/ideas')}>Gift ideas</button></div></section>;
  const filters = <div className="chips" role="group" aria-label="Show">{([['all', 'All', days.length], ['mine', 'Mine', 0], ['special', 'Special days', 0]] as const).map(([k, l, n]) => <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>)}</div>;
  const setup = !set && <div className="group"><Row icon="heart" paper="peach" title="Who do you celebrate?" sub="Adds days like Mother's Day or Eid, only the ones you want." onClick={() => go('dates/setup')} /></div>;
  const rows = <div className="group">{shown.map((c) => <Row key={c.item.id} onClick={() => go(`dates/day/${c.item.id}`)} lead={<Face c={c} />} title={c.item.title} sub={[when(c), milestoneLabel(c.item, c.occ)?.toLowerCase()].filter(Boolean).join(', ')} value={far(c.days)} end={<></>} />)}{!shown.length && <p className="item muted">Nothing here yet.</p>}</div>;
  const none = <Empty icon="cake" title="Never miss a birthday again"><p>Add one and Pinboard tells you a few days before, the evening before and on the day.</p><button className="btn pin" onClick={() => setAdding({})}><Icon name="plus" />Add a birthday</button><button className="btn" onClick={() => go('dates/setup')}>Set up special days</button></Empty>;
  const sheet = adding && <Edit init={adding} onClose={() => setAdding(null)} />;
  if (wide) return <div className="in"><WideHead over="The days that matter" a={a} b={b} end={<div className="row gap8"><IB icon="settings" label="Special days" onClick={() => go('dates/setup')} /><button className="btn ink" onClick={() => setAdding({})}><Icon name="plus" />New date</button></div>} />
    {days.length ? <div className="grid2"><div className="col">{hero}{setup}<div className="group"><Row icon="gift" paper="blue" title="Gift ideas" sub={TIPS[new Date().getDate() % TIPS.length]} to="dates/ideas" /><Row icon="chat" paper="lilac" title="Messages" sub="Words to start from when a blank page is no help" to="dates/messages" /></div></div><div className="col"><div className="sect"><h2 className="h-t">Coming up</h2>{filters}</div>{rows}</div></div> : none}{sheet}</div>;
  return <div className="in"><TopBar title="Dates" sub="The days that matter" acts={<><IB icon="settings" label="Special days" onClick={() => go('dates/setup')} /><IB icon="plus" label="New date" onClick={() => setAdding({})} /></>} /><Headline a={a} b={b} />{days.length ? <>{hero}<Pane>{setup}{filters}{rows}</Pane></> : <Pane>{none}</Pane>}{sheet}</div>;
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
  const at = c ? ymdDate(c.occ) : new Date(`${mine!.date}T12:00`), title = mine?.title ?? c!.item.title;
  const alerts = c?.item.alerts ?? [];
  const born = mine?.know_year ? new Date(`${mine.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const cal = () => void download(new Blob([buildIcs({ name: 'Pinboard', host: 'pinboard', reminders: [], dates: mine ? [{ id, title: mine.title, type: mine.type, date: mine.date, yearly: mine.yearly }] : [{ id, title: c!.item.title, type: 'other', date: `${c!.occ.y}-${String(c!.occ.m).padStart(2, '0')}-${String(c!.occ.d).padStart(2, '0')}`, yearly: false }] })], { type: 'text/calendar' }), `${title}.ics`);
  const more = <>{mine && <IB icon="pencil" label="Edit" tone={wide ? '' : 'bare'} onClick={() => setEdit(true)} />}<IB icon="more" label="More" tone={wide ? '' : 'bare'} onClick={(e) => openMenu(e, [{ icon: 'calendar', label: 'Add to calendar', run: cal }, { icon: 'gift', label: 'Gift ideas', run: () => go('dates/ideas') }, 'line', mine ? { icon: 'trash', label: 'Delete', danger: true, run: () => { go('dates', { replace: true }); deleteDate(id); } } : { icon: 'x', label: 'Turn this day off', run: () => { const d = resolveDates(state().profile.settings), sid = id.slice(3); saveSettings({ dates: { ...d, disabledSpecial: [...new Set([...d.disabledSpecial, sid])], enabledSpecial: d.enabledSpecial.filter((x) => x !== sid) } }); go('dates', { replace: true }); toast(`${c!.item.title} is off`, undefined, 'check'); } }])} /></>;
  return (
    <div className="in narrow"><Bar title="" to="dates" end={more} />
      <div className="col gap8" style={{ alignItems: 'center', textAlign: 'center' }}>{c ? <Face c={c} size={108} /> : <Pic name={title} size={108} />}
        <h1 className="h-m" style={{ marginTop: 8 }}>{title}</h1><p className="muted">{at.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}{c && milestoneLabel(c.item, c.occ) ? `. ${milestoneLabel(c.item, c.occ)}.` : ''}</p>{c && <span className="chip on">{whenLabel(c.days)}</span>}</div>
      <Head title="Nudges" end={mine && <button className="more" onClick={() => setEdit(true)}>Change</button>} />
      <div className="group">{alerts.map((x, i) => <div key={i} className="item"><Icon name="bell" size={22} /><span className="tx"><b>{x.days === 0 ? 'On the day' : `${plural(x.days, 'day')} before`}</b><span>{clock(x.time)}</span></span></div>)}{!alerts.length && <p className="item muted">None for this one.</p>}{born && <Row icon="calendar" title={mine!.type === 'birthday' ? 'Born' : 'First time'} value={born} />}</div>
      <Head title={mine ? 'Things they mentioned' : 'An idea'} />
      {mine ? <div className="card paper-yellow" style={{ background: 'var(--paper)' }}><textarea className="ta-n" style={{ minHeight: 72 }} aria-label="Gift hints and notes" placeholder="Write it down the moment they mention something." value={notes} onChange={(e) => { setNotes(e.target.value); saveDate(id, { notes: e.target.value || null }); }} /></div>
        : <div className="card paper-yellow col gap8" style={{ background: 'var(--paper)' }}><p>{c!.item.idea}</p><p className="small muted">{c!.item.about}</p></div>}
      <button className="btn ink foot" onClick={() => go('dates/messages')}>Write a message</button>
      {edit && mine && <Edit init={mine} onClose={() => setEdit(false)} />}
    </div>
  );
}

function AlertPicker({ value, onChange }: { value: Alert[]; onChange: (a: Alert[]) => void }) {
  return <div className="col gap12"><Seg label="Alerts" value={presetOf(value) ?? ''} set={(v) => onChange(ALERT_PRESETS[v])} options={Object.keys(ALERT_PRESETS).map((k) => ({ v: k, l: k }))} />
    <div className="group">{value.map((a, i) => <div key={i} className="item gap8" style={{ gap: 8 }}><select className="input low" style={{ flex: 1, minWidth: 0, padding: '8px 26px 8px 12px', backgroundPosition: 'right 6px center' }} aria-label="Days before" value={a.days} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, days: +e.target.value } : x)))}>{[0, 1, 2, 3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d ? `${plural(d, 'day')} before` : 'On the day'}</option>)}</select><input type="time" className="input low" style={{ width: 124, paddingInline: 10 }} aria-label="At" value={a.time} onChange={(e) => e.target.value && onChange(value.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} /><IB icon="x" label="Remove alert" tone="bare" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))} /></div>)}
      {value.length < 6 && <button className="item" onClick={() => onChange([...value, { days: 1, time: '18:00' }])}><Icon name="plus" size={22} /><span className="tx"><b>Add a nudge</b></span></button>}</div></div>;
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
    <Sheet onClose={onClose} head={<div className="mbar"><IB icon="x" label="Cancel" tone="soft" size="sm" onClick={onClose} /><h2 className="h-s">{v.id ? 'Edit date' : 'New date'}</h2><button className="btn ink sm" onClick={save}>Save</button></div>}>
      <Field label="What is it?" bad={bad && !v.title?.trim() ? 'Give it a name first.' : undefined}>{(id) => <input id={id} className="input" autoFocus={!v.id} placeholder={v.type === 'birthday' ? "Ayesha's birthday" : 'Our anniversary'} value={v.title ?? ''} onChange={(e) => put({ title: e.target.value })} />}</Field>
      <div className="chips many" role="group" aria-label="Kind">{Object.entries(EVENT_TYPES).map(([k, t]) => <button key={k} className="chip" aria-pressed={v.type === k} onClick={() => put({ type: k })}>{t.label}</button>)}</div>
      <Field label="Date" bad={bad && !v.date ? 'Pick the day.' : undefined} hint={v.type === 'birthday' && v.know_year ? 'Use the birth year to see how old they turn.' : undefined}>{(id) => <input id={id} type="date" className="input" value={v.date ?? ''} onChange={(e) => put({ date: e.target.value })} />}</Field>
      <div className="group"><div className="item"><span className="tx"><b>Every year</b></span><Switch on={!!v.yearly} set={(x) => put({ yearly: x })} label="Every year" /></div><div className="item"><span className="tx"><b>I know the year</b><span>Shows the age or the number of years</span></span><Switch on={!!v.know_year} set={(x) => put({ know_year: x })} label="I know the year" /></div></div>
      <div className="field"><span className="lab">Tell me</span><AlertPicker value={v.alerts ?? st.dateAlerts} onChange={(a) => put({ alerts: a })} /></div>
    </Sheet>
  );
}

function Ideas() {
  const wide = useWide();
  const st = resolveDates(useStore((s) => s.profile.settings));
  const [tab, setTab] = useState<'gifts' | 'add'>('gifts');
  const [cat, setCat] = useState('All');
  const [adding, setAdding] = useState<Partial<KeepDate> | null>(null);
  const cats = ['All', ...new Set(GIFT_IDEAS.map((g) => g.cat))];
  const P = ['yellow', 'peach', 'blue', 'lilac', 'green', 'sand'];
  const adds = ADD_IDEAS.filter((a) => !a.couple || st.partner !== 'none');
  const keep = async (g: (typeof GIFT_IDEAS)[number]) => { await navigator.clipboard.writeText(`${g.t}: ${g.d}`); toast("Copied. Paste it into a date's notes.", undefined, 'check'); };
  const gifts = GIFT_IDEAS.filter((g) => cat === 'All' || g.cat === cat), half = Math.ceil(gifts.length / 2);
  const gift = (g: (typeof GIFT_IDEAS)[number], i: number) => <div key={g.t} className="item"><span className={`tile paper-${P[i % P.length]}`}><Icon name={g.cat === 'Experiences' ? 'star' : g.cat === 'Long distance' ? 'globe' : g.cat === 'Gifts' ? 'gift' : 'heart'} size={21} /></span><span className="tx"><b>{g.t}</b><span>{g.d}</span></span><span className="val">{g.cost}</span><IB icon="copy" label={`Copy ${g.t}`} tone="bare" size="sm" onClick={() => void keep(g)} /></div>;
  const name = st.partnerName || 'Partner';
  return (
    <div className="in"><Bar title="Ideas" to="dates" sub={wide ? 'Gifts people keep, and dates worth adding.' : undefined} />
      <Seg label="Ideas" value={tab} set={setTab} options={[{ v: 'gifts', l: 'Gift ideas' }, { v: 'add', l: 'Dates to add' }]} />
      {tab === 'gifts' ? <><div className="chips" role="group" aria-label="Kind">{cats.map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
        {wide ? <div className="grid2"><div className="group">{gifts.slice(0, half).map(gift)}</div>{gifts.length > 1 && <div className="group">{gifts.slice(half).map((g, i) => gift(g, i + half))}</div>}</div> : <div className="group">{gifts.map(gift)}</div>}
        <p className="hint">Ideas to start from. Pinboard doesn't sell anything.</p></>
        : <div className="group" style={{ maxWidth: 640 }}>{adds.map((a) => <div key={a.title} className="item"><span className="tx"><b>{a.title.replace('{name}', name)}</b><span>{a.why}</span></span><button className="chip sm quiet" onClick={() => setAdding({ title: a.title.replace('{name}', name), type: a.type })}><Icon name="plus" size={16} />Add</button></div>)}</div>}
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
    return <article key={key} className="msg"><textarea aria-label={`Message ${i + 1}`} value={text} onChange={(e) => setMine({ ...mine, [key]: e.target.value })} /><div className="row gap8" style={{ marginTop: 10 }}><button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(text); toast('Copied.', undefined, 'check'); }}><Icon name="copy" size={16} />Copy</button><button className="btn sm" onClick={async () => { if (await shareText(TEMPLATES[kind].label, text) === 'copied') toast('Copied. Paste it into your chat.', undefined, 'check'); }}><Icon name="share" size={16} />Share</button></div></article>;
  };
  return (
    <div className="in"><Bar title={name.trim() ? `For ${name.trim()}` : 'Messages'} to="dates" />
      <div className="chips">{Object.entries(TEMPLATES).map(([k, t]) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{t.label}</button>)}</div>
      <div className="two" style={{ maxWidth: 560 }}><Field label="To">{(id) => <input id={id} className="input" placeholder="Their name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>{bodies.some((b) => b.includes('{years}')) && <Field label="Years">{(id) => <input id={id} className="input" inputMode="numeric" placeholder="5" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, ''))} />}</Field>}</div>
      <div className={wide ? 'grid2' : 'col gap12'}>{bodies.map(card)}</div>
      <p className="hint">{wide ? 'Click' : 'Tap'} the words to change them until they sound like you.</p>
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
    <div className="in"><Bar title="Special days" to="dates" sub="Pick what you celebrate. Everything else stays quiet." />
      <div className={wide ? 'grid2' : 'col gap16'}>
        <div className="col gap16">
          <div className="field"><span className="lab">Who do you celebrate with?</span><div className="chips many">{(Object.entries(PARTNERS) as [Partner, string][]).map(([k, l]) => <button key={k} className="chip" aria-pressed={!!settings.dates && st.partner === k} onClick={() => put({ partner: k })}>{k === 'none' ? 'Just me' : l}</button>)}</div></div>
          <div className="two">{st.partner !== 'none' && <Field label="Their name">{(id) => <input id={id} className="input" defaultValue={st.partnerName} onBlur={(e) => put({ partnerName: e.target.value.trim() })} />}</Field>}<Field label="Your name" hint="Signs your messages">{(id) => <input id={id} className="input" defaultValue={st.myName} onBlur={(e) => put({ myName: e.target.value.trim() })} />}</Field></div>
          <div className="field"><span className="lab">Nudges for special days</span><AlertPicker value={st.specialAlerts} onChange={(a) => put({ specialAlerts: a })} /></div>
        </div>
        <div className="col gap12"><div className="group">{list.map(({ s, on }) => { const [, icon, paper] = DAY_ICON.find(([x]) => x.test(s.name)) ?? (['', 'calendar', 'lilac'] as const); return <div key={s.id} className="item"><span className={`tile paper-${paper}`}><Icon name={icon} size={21} /></span><span className="tx"><b>{s.name}</b><span>{ymdDate(on).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. {s.about}</span></span><Switch label={s.name} on={!!settings.dates && specialEnabled(s.id, s.for, st)} set={(v) => toggle(s.id, v)} /></div>; })}</div>{list.some(({ s }) => s.rule.hijri) && <p className="hint">Eid follows the Umm al-Qura calendar. Where you live it can be a day later.</p>}</div>
      </div>
      {!wide && <button className="btn ink foot" onClick={() => { if (!settings.dates) put({}); go('dates', { replace: true }); }}>Done</button>}
    </div>
  );
}
