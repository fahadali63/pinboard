import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { Icon } from '../Icon';
import { Empty, Sheet, Switch } from '../ui';
import {
  allDayItems, nextOccurrence, daysBetween, whenLabel, milestoneLabel, resolveKeepsake,
  SPECIAL_DAYS, EVENT_TYPES, ADD_IDEAS, GIFT_IDEAS, TEMPLATES, TIPS, ALERT_PRESETS, type DayItem, type Alert,
} from '../../../shared/keepsake';
import type { KeepDate, KeepsakeSettings } from '../../../shared/types';
import { download } from '../../lib/device';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const todayYmd = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; };
const fmtTime = (t: string) => { const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const alertText = (a: Alert) => `${a.days === 0 ? 'On the day' : a.days === 1 ? '1 day before' : `${a.days} days before`}, ${fmtTime(a.time)}`;

type Tab = 'upcoming' | 'ideas' | 'messages' | 'setup';

export function DaysView() {
  const s = useStore();
  const st = resolveKeepsake(s.profile?.settings.keepsake);
  const [tab, setTab] = useState<Tab>('upcoming');
  const [filter, setFilter] = useState<'all' | 'mine' | 'special'>('all');
  const [edit, setEdit] = useState<Partial<KeepDate> | null>(null);
  const [open, setOpen] = useState<DayItem | null>(null);
  const setSt = (patch: Partial<KeepsakeSettings>) => s.updateSettings({ keepsake: { ...st, ...patch } });

  const t = todayYmd();
  const upcoming = useMemo(() => allDayItems(s.dates, st)
    .filter((i) => filter === 'all' || (filter === 'mine' ? i.kind === 'mine' : i.kind === 'special'))
    .map((i) => ({ i, o: nextOccurrence(i, t) }))
    .filter((x) => x.o)
    .sort((a, b) => daysBetween(t, a.o!) - daysBetween(t, b.o!)), [s.dates, st, filter]);

  const next = upcoming.find((x) => x.i.key) ?? upcoming[0];
  const tip = TIPS[new Date().getDate() % TIPS.length];

  function exportIcs() {
    const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pinboard//EN'];
    for (const { i, o } of upcoming) {
      const ds = `${o!.y}${String(o!.m).padStart(2, '0')}${String(o!.d).padStart(2, '0')}`;
      lines.push('BEGIN:VEVENT', `UID:${i.id}@pinboard`, `DTSTART;VALUE=DATE:${ds}`, `SUMMARY:${esc(i.title)}`,
        ...(i.idea ? [`DESCRIPTION:${esc(i.idea)}`] : []), ...((i.kind === 'mine' && (i.src as KeepDate).yearly) || i.kind === 'special' ? ['RRULE:FREQ=YEARLY'] : []),
        ...i.alerts.map((a) => {
          // All-day events start at 00:00, so "1 day before at 23:00" is 60 minutes before start.
          const [h, m] = a.time.split(':').map(Number);
          const mins = a.days * 1440 - (h * 60 + m);
          return ['BEGIN:VALARM', `TRIGGER:${mins > 0 ? '-' : ''}PT${Math.abs(mins)}M`, 'ACTION:DISPLAY', `DESCRIPTION:${esc(i.title)}`, 'END:VALARM'];
        }).flat(), 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    download(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'pinboard-dates.ics');
  }

  return (
    <section className="column" aria-label="Dates">
      <div className="column-head wide">
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1>Dates</h1>
          <button className="icon-btn" aria-label="Search" title="Search" onClick={() => s.focusSearch()}><Icon name="search" /></button>
          <button className="icon-btn on" aria-label="Add a date" title="Add a date" onClick={() => setEdit({ type: 'birthday', yearly: true, know_year: true })}><Icon name="plus" /></button>
        </div>
        <div className="seg" role="tablist" aria-label="Sections" style={{ alignSelf: 'flex-start' }}>
          {(['upcoming', 'ideas', 'messages', 'setup'] as Tab[]).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{{ upcoming: 'Upcoming', ideas: 'Ideas', messages: 'Messages', setup: 'Set up' }[k]}</button>
          ))}
        </div>
      </div>
      <div className="column-scroll">
        <div className="days-wrap wide">
          {tab === 'upcoming' && <>
            {!s.dates.length && (
              <div className="banner"><span style={{ flex: 1 }}>{st.herName ? `Add ${st.herName}'s birthday and your anniversary first.` : 'Add her birthday and your anniversary first. Then turn on notifications in Settings.'}</span>
                <button className="btn sm primary" onClick={() => setTab('setup')}>Set up</button></div>
            )}
            {next && (
              <button className="next-up" onClick={() => setOpen(next.i)}>
                <div className="big">{daysBetween(t, next.o!)}<small>{daysBetween(t, next.o!) === 1 ? 'day' : 'days'}</small></div>
                <span className="when">Next up · {whenLabel(daysBetween(t, next.o!))}</span>
                <h2>{next.i.title}</h2>
                <p className="muted">{new Date(next.o!.y, next.o!.m - 1, next.o!.d).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}{milestoneLabel(next.i, next.o!) ? ` · ${milestoneLabel(next.i, next.o!)}` : ''}</p>
                {next.i.idea && <p className="small" style={{ gridColumn: '1 / -1' }}>{next.i.idea}</p>}
              </button>
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div className="seg" role="group" aria-label="Filter">
                {(['all', 'mine', 'special'] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{{ all: 'Everything', mine: 'My dates', special: 'Special days' }[f]}</button>)}
              </div>
              <span style={{ flex: 1 }} />
              <button className="btn sm quiet" onClick={exportIcs}><Icon name="calendar" size={18} />Add to calendar</button>
            </div>
            <div className="group">
              {upcoming.length === 0 && <Empty title="Nothing here yet" body="Add a date with the + button." />}
              {upcoming.map(({ i, o }) => {
                const n = daysBetween(t, o!);
                return (
                  <button key={i.id} className={`day-row ${n <= 7 ? 'soon' : ''}`} onClick={() => setOpen(i)}>
                    <div className="day-date"><span>{MON[o!.m - 1]}</span><b>{o!.d}</b></div>
                    <div><div className="t">{i.title}</div><div className="cat">{[i.cat, milestoneLabel(i, o!)].filter(Boolean).join(' · ')}</div></div>
                    <div className="when">{whenLabel(n)}</div>
                  </button>
                );
              })}
            </div>
            <p className="footnote muted" style={{ margin: 0 }}>{tip}</p>
          </>}

          {tab === 'ideas' && <IdeasTab onAdd={(title, type) => setEdit({ title, type, yearly: true, know_year: true })} />}
          {tab === 'messages' && <MessagesTab st={st} dates={s.dates} />}
          {tab === 'setup' && <SetupTab st={st} setSt={setSt} onAdd={(title, type) => setEdit({ title, type, yearly: true, know_year: true })} />}
        </div>
      </div>
      {edit && <DateSheet init={edit} st={st} onClose={() => setEdit(null)} />}
      {open && <DayDetail item={open} onClose={() => setOpen(null)} onEdit={() => { setEdit(open.src as KeepDate); setOpen(null); }} />}
    </section>
  );
}

function DayDetail({ item, onClose, onEdit }: { item: DayItem; onClose: () => void; onEdit: () => void }) {
  const o = nextOccurrence(item, todayYmd())!;
  const n = daysBetween(todayYmd(), o);
  return (
    <Sheet title={item.title} onClose={onClose} footer={item.kind === 'mine' ? <button className="btn sm primary" onClick={onEdit}>Edit date</button> : undefined}>
      <div className="sheet-body">
        <p style={{ margin: 0, fontSize: 17 }}><b>{whenLabel(n)}</b> · {new Date(o.y, o.m - 1, o.d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
        {milestoneLabel(item, o) && <p className="muted" style={{ margin: 0 }}>{milestoneLabel(item, o)}</p>}
        {item.about && <p style={{ margin: 0 }}>{item.about}</p>}
        {item.idea && <div className="banner"><Icon name="gift" /><span>{item.idea}</span></div>}
        <div><div className="small muted" style={{ marginBottom: 6 }}>Alerts</div>{item.alerts.map((a, i) => <div key={i} className="small">{alertText(a)}</div>)}</div>
      </div>
    </Sheet>
  );
}

function DateSheet({ init, st, onClose }: { init: Partial<KeepDate>; st: KeepsakeSettings; onClose: () => void }) {
  const s = useStore();
  const [f, setF] = useState<Partial<KeepDate>>({ type: 'other', yearly: true, know_year: true, ...init });
  const [custom, setCustom] = useState(!!init.alerts);
  const set = (p: Partial<KeepDate>) => setF((x) => ({ ...x, ...p }));
  const [month, day] = f.date ? f.date.split('-').slice(1).map(Number) : [new Date().getMonth() + 1, new Date().getDate()];
  const year = f.date ? Number(f.date.slice(0, 4)) : new Date().getFullYear();

  const submit = async () => {
    if (!f.title?.trim()) return;
    const y = f.know_year ? year : 2000;
    const row = {
      title: f.title.trim(), type: f.type ?? 'other', date: `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      yearly: f.yearly ?? true, know_year: f.know_year ?? true, notes: f.notes || null, alerts: custom ? (f.alerts ?? st.dateAlerts) : null,
    };
    if (f.id) await s.saveDate(f.id, row); else await s.createDate(row);
    onClose();
  };

  return (
    <Sheet title={f.id ? 'Edit date' : 'New date'} onClose={onClose}
      footer={<>
        {f.id && <button className="btn sm danger" onClick={() => { s.deleteDate(f.id!); s.toast(`Deleted ${f.title}.`); onClose(); }}>Delete date</button>}
        <span style={{ flex: 1 }} />
        <button className="btn sm quiet" onClick={onClose}>Cancel</button>
        <button className="btn sm primary" onClick={submit} disabled={!f.title?.trim()}>Save date</button>
      </>}>
      <div className="sheet-body">
        <label className="field"><span>What is it?</span><input className="input" autoFocus value={f.title ?? ''} placeholder="Her birthday" onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="field"><span>Type</span>
          <select className="select" value={f.type} onChange={(e) => set({ type: e.target.value })}>
            {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.3fr', gap: 8 }}>
          <label className="field"><span>Month</span>
            <select className="select" value={month} onChange={(e) => set({ date: `${year}-${String(e.target.value).padStart(2, '0')}-${String(day).padStart(2, '0')}` })}>
              {MON.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </label>
          <label className="field"><span>Day</span><input className="input" type="number" min={1} max={31} value={day} onChange={(e) => set({ date: `${year}-${String(month).padStart(2, '0')}-${String(Math.max(1, Math.min(31, Number(e.target.value) || 1))).padStart(2, '0')}` })} /></label>
          <label className="field"><span>Year</span><input className="input" type="number" min={1900} max={2200} disabled={!f.know_year} value={f.know_year ? year : ''} placeholder="Unknown" onChange={(e) => set({ date: `${e.target.value}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` })} /></label>
        </div>
        <div className="group">
          <div className="group-row"><span className="grow">I know the year<span className="small muted" style={{ display: 'block' }}>Shows age and years together</span></span><Switch label="Know the year" checked={!!f.know_year} onChange={(v) => set({ know_year: v })} /></div>
          <div className="group-row"><span className="grow">Every year</span><Switch label="Every year" checked={!!f.yearly} onChange={(v) => set({ yearly: v })} /></div>
          <div className="group-row"><span className="grow">Custom alerts<span className="small muted" style={{ display: 'block' }}>{custom ? '' : `Default: ${st.dateAlerts.map(alertText).join('; ')}`}</span></span><Switch label="Custom alerts" checked={custom} onChange={setCustom} /></div>
        </div>
        {custom && <AlertsEditor value={f.alerts ?? st.dateAlerts} onChange={(alerts) => set({ alerts })} />}
        <label className="field"><span>Gift hints & notes</span><textarea className="textarea" value={f.notes ?? ''} placeholder="She mentioned the blue scarf at the market…" onChange={(e) => set({ notes: e.target.value })} /></label>
      </div>
    </Sheet>
  );
}

function AlertsEditor({ value, onChange }: { value: Alert[]; onChange: (a: Alert[]) => void }) {
  return (
    <div className="group">
      <div className="group-row" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span className="small muted grow">Presets</span>
        {Object.entries(ALERT_PRESETS).map(([k, v]) => <button key={k} className="btn sm" onClick={() => onChange(v.map((a) => ({ ...a })))}>{k}</button>)}
      </div>
      {value.map((a, i) => (
        <div className="group-row" key={i}>
          <select className="select" style={{ textAlign: 'left' }} aria-label="Days before" value={a.days} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, days: Number(e.target.value) } : x)))}>
            {[0, 1, 2, 3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}</option>)}
          </select>
          <span className="grow" />
          <input className="input" type="time" aria-label="Time" value={a.time} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} />
          <button className="icon-btn" aria-label="Remove alert" onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
        </div>
      ))}
      <div className="group-row"><button className="btn sm quiet" onClick={() => onChange([...value, { days: 1, time: '09:00' }])}><Icon name="plus" size={18} />Add alert</button></div>
    </div>
  );
}

function IdeasTab({ onAdd }: { onAdd: (title: string, type: string) => void }) {
  const [cat, setCat] = useState('All');
  const cats = ['All', ...new Set(GIFT_IDEAS.map((g) => g.cat))];
  return <>
    <div>
      <h2 style={{ font: '600 17px var(--font-rounded)', margin: '0 0 8px' }}>Gift & date ideas</h2>
      <div className="seg" role="group" aria-label="Category" style={{ flexWrap: 'wrap' }}>{cats.map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
    </div>
    <div className="idea-grid">
      {GIFT_IDEAS.filter((g) => cat === 'All' || g.cat === cat).map((g) => (
        <div className="idea" key={g.t}><b>{g.t}</b><p>{g.d}</p><div className="cost">{g.cat} · {g.cost}</div></div>
      ))}
    </div>
    <div>
      <h2 style={{ font: '600 17px var(--font-rounded)', margin: '8px 0' }}>Dates worth tracking</h2>
      <div className="group">
        {ADD_IDEAS.map((a) => (
          <div className="group-row" key={a.title}>
            <div className="grow"><div style={{ fontWeight: 600 }}>{a.title}</div><div className="small muted">{a.why}</div></div>
            <button className="btn sm" onClick={() => onAdd(a.title, a.type)}>Add date</button>
          </div>
        ))}
      </div>
    </div>
  </>;
}

function MessagesTab({ st, dates }: { st: KeepsakeSettings; dates: KeepDate[] }) {
  const toast = useStore((s) => s.toast);
  const [occ, setOcc] = useState('birthday');
  const [v, setV] = useState(0);
  const ann = dates.find((d) => d.type === 'anniversary' && d.know_year);
  const years = ann ? `${new Date().getFullYear() - Number(ann.date.slice(0, 4))} years` : 'All these years';
  const tpl = TEMPLATES[occ];
  const fill = (x: string) => x.replace(/\{her\}/g, st.herName || 'love').replace(/\{me\}/g, st.myName || 'Me').replace(/\{years\}/g, years);
  const body = fill(tpl.bodies[v % tpl.bodies.length]);
  return <>
    <div className="seg" role="group" aria-label="Occasion" style={{ flexWrap: 'wrap' }}>
      {Object.entries(TEMPLATES).map(([k, t]) => <button key={k} aria-pressed={occ === k} onClick={() => { setOcc(k); setV(0); }}>{t.label}</button>)}
    </div>
    <div className="group"><div className="group-row" style={{ whiteSpace: 'pre-wrap', alignItems: 'flex-start' }}>{body}</div></div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {tpl.bodies.length > 1 && <button className="btn sm" onClick={() => setV(v + 1)}>Another version</button>}
      <button className="btn sm" onClick={() => { navigator.clipboard.writeText(body); toast('Copied the message'); }}><Icon name="copy" size={18} />Copy</button>
      <a className="btn sm primary" href={`https://wa.me/?text=${encodeURIComponent(body)}`} target="_blank" rel="noreferrer noopener"><Icon name="message" size={18} />Send on WhatsApp</a>
    </div>
    {!st.herName && <p className="small faint" style={{ margin: 0 }}>Add her name in Set up to personalise these.</p>}
  </>;
}

function SetupTab({ st, setSt, onAdd }: { st: KeepsakeSettings; setSt: (p: Partial<KeepsakeSettings>) => void; onAdd: (t: string, type: string) => void }) {
  const toggle = (id: string, on: boolean) => setSt({
    enabledSpecial: on ? [...new Set([...st.enabledSpecial, id])] : st.enabledSpecial.filter((x) => x !== id),
    disabledSpecial: on ? st.disabledSpecial.filter((x) => x !== id) : [...new Set([...st.disabledSpecial, id])],
  });
  return <>
    <div className="group">
      <div className="group-row"><span className="grow">Her name</span><input className="input" defaultValue={st.herName} placeholder="Name" onBlur={(e) => setSt({ herName: e.target.value.trim() })} /></div>
      <div className="group-row"><span className="grow">Your name</span><input className="input" defaultValue={st.myName} placeholder="Name" onBlur={(e) => setSt({ myName: e.target.value.trim() })} /></div>
      <div className="group-row"><span className="grow">She is your</span>
        <select className="select" value={st.relationship} onChange={(e) => setSt({ relationship: e.target.value as KeepsakeSettings['relationship'] })}>
          <option value="gf">Girlfriend</option><option value="wife">Wife</option><option value="both">Show both</option>
        </select>
      </div>
    </div>
    <div className="group">
      {[['Her birthday', 'birthday'], ['Our anniversary', 'anniversary']].map(([t, type]) => (
        <div className="group-row" key={t}><span className="grow">{t}</span><button className="btn sm" onClick={() => onAdd(t, type)}>Add date</button></div>
      ))}
    </div>
    <div>
      <h2 style={{ font: '600 13px var(--font-sans)', color: 'var(--ink-muted)', margin: '0 0 6px 16px' }}>Alerts for your dates</h2>
      <AlertsEditor value={st.dateAlerts} onChange={(dateAlerts) => setSt({ dateAlerts })} />
    </div>
    <div>
      <h2 style={{ font: '600 13px var(--font-sans)', color: 'var(--ink-muted)', margin: '0 0 6px 16px' }}>Alerts for special days</h2>
      <AlertsEditor value={st.specialAlerts} onChange={(specialAlerts) => setSt({ specialAlerts })} />
    </div>
    <div>
      <h2 style={{ font: '600 13px var(--font-sans)', color: 'var(--ink-muted)', margin: '0 0 6px 16px' }}>Special days to follow</h2>
      <div className="group">
        {SPECIAL_DAYS.map((d) => {
          const on = st.enabledSpecial.includes(d.id) || (!st.disabledSpecial.includes(d.id) && (!d.rel || st.relationship === 'both' || d.rel === st.relationship));
          return (
            <div className="group-row" key={d.id}>
              <div className="grow"><div style={{ fontWeight: 500 }}>{d.name}</div><div className="small muted">{d.cat} · {d.about}</div></div>
              <Switch label={d.name} checked={on} onChange={(v) => toggle(d.id, v)} />
            </div>
          );
        })}
      </div>
    </div>
  </>;
}
