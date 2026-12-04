import { useMemo, useState } from 'react';
import { useStore, type DaysTab } from '../../lib/store';
import { MenuToggle } from '../MenuToggle';
import { DotRing } from '../DotRing';
import { Icon } from '../Icon';
import { Empty, Sheet, Switch } from '../ui';
import {
  allDayItems, nextOccurrence, daysBetween, whenLabel, milestoneLabel, resolveDates, specialEnabled,
  SPECIAL_DAYS, EVENT_TYPES, ADD_IDEAS, GIFT_IDEAS, TEMPLATES, TIPS, ALERT_PRESETS, PARTNERS, type DayItem, type Alert, type Partner,
} from '../../../shared/dates';
import type { KeepDate, DatesSettings } from '../../../shared/types';
import { download } from '../../lib/device';
import { ProfileButton } from '../Account';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const todayYmd = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; };
const fmtTime = (t: string) => { const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const alertText = (a: Alert) => `${a.days === 0 ? 'On the day' : a.days === 1 ? '1 day before' : `${a.days} days before`}, ${fmtTime(a.time)}`;

type Tab = DaysTab;

export function DaysView() {
  const s = useStore();
  const st = resolveDates(s.profile?.settings);
  const tab = s.daysTab;
  const setTab = s.setDaysTab;
  const [filter, setFilter] = useState<'all' | 'mine' | 'special'>('all');
  const [edit, setEdit] = useState<Partial<KeepDate> | null>(null);
  const [open, setOpen] = useState<DayItem | null>(null);
  const setSt = (patch: Partial<DatesSettings>) => s.updateSettings({ dates: { ...st, ...patch } });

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
    <main className="column" aria-label="Dates">
      <div className="column-head wide">
        <div className="column-title">
          <MenuToggle />
          <h1>Dates</h1>
          <button className="icon-btn" aria-label="Search" title="Search" onClick={() => s.focusSearch()}><Icon name="search" /></button>
          <button className="icon-btn on" aria-label="Add a date" title="Add a date" onClick={() => setEdit({ type: 'birthday', yearly: true, know_year: true })}><Icon name="plus" /></button>
          <ProfileButton />
        </div>
        <div className="seg seg-fill" role="tablist" aria-label="Sections">
          {(['upcoming', 'ideas', 'messages', 'setup'] as Tab[]).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{{ upcoming: 'Upcoming', ideas: 'Ideas', messages: 'Messages', setup: 'Set up' }[k]}</button>
          ))}
        </div>
      </div>
      <div className="column-scroll">
        <div className="days-wrap wide">
          {tab === 'upcoming' && <>
            {!s.dates.length && (
              <div className="banner"><span style={{ flex: 1 }}>{st.partner !== 'none' && st.partnerName ? `Start with ${st.partnerName}'s birthday and the birthdays of your family.` : 'Start with the birthdays and anniversaries you never want to miss.'}</span>
                <button className="btn sm primary" onClick={() => setTab('setup')}>Set up</button></div>
            )}
            {next && (
              <button className="next-up" onClick={() => setOpen(next.i)}>
                <div className="big">
                  <DotRing days={daysBetween(t, next.o!)} dots={24} size={76} dot={3} />
                  <span>{daysBetween(t, next.o!)}<small>{daysBetween(t, next.o!) === 1 ? 'day' : 'days'}</small></span>
                </div>
                <span className="when">Next up</span>
                <h2>{next.i.title}</h2>
                <p className="muted">{new Date(next.o!.y, next.o!.m - 1, next.o!.d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{milestoneLabel(next.i, next.o!) ? ` · ${milestoneLabel(next.i, next.o!)}` : ''}</p>
                {next.i.idea && <p className="small" style={{ gridColumn: '1 / -1' }}>{next.i.idea}</p>}
              </button>
            )}
            <div className="days-filter">
              <div className="seg" role="group" aria-label="Filter">
                {(['all', 'mine', 'special'] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{{ all: 'Everything', mine: 'My dates', special: 'Special days' }[f]}</button>)}
              </div>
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

          {tab === 'ideas' && <IdeasTab st={st} onAdd={(title, type) => setEdit({ title, type, yearly: true, know_year: true })} />}
          {tab === 'messages' && <MessagesTab st={st} dates={s.dates} />}
          {tab === 'setup' && <SetupTab st={st} setSt={setSt} onAdd={(title, type) => setEdit({ title, type, yearly: true, know_year: true })} />}
        </div>
      </div>
      {edit && <DateSheet init={edit} st={st} onClose={() => setEdit(null)} />}
      {open && <DayDetail item={open} onClose={() => setOpen(null)} onEdit={() => { setEdit(open.src as KeepDate); setOpen(null); }} />}
    </main>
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

function DateSheet({ init, st, onClose }: { init: Partial<KeepDate>; st: DatesSettings; onClose: () => void }) {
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
        <label className="field"><span>What is it?</span><input className="input" autoFocus value={f.title ?? ''} placeholder="Mum's birthday" onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="field"><span>Type</span>
          <select className="select" value={f.type} onChange={(e) => set({ type: e.target.value })}>
            {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <div className="date-fields">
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
        <label className="field"><span>Gift hints & notes</span><textarea className="textarea" value={f.notes ?? ''} placeholder="Mentioned the blue scarf at the market" onChange={(e) => set({ notes: e.target.value })} /></label>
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
        <div className="group-row alert-row" key={i}>
          <select className="select" style={{ textAlign: 'left' }} aria-label="Days before" value={a.days} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, days: Number(e.target.value) } : x)))}>
            {[0, 1, 2, 3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}</option>)}
          </select>
          <input className="input" type="time" aria-label="Time" value={a.time} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} />
          <button className="icon-btn" aria-label="Remove alert" onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
        </div>
      ))}
      <div className="group-row"><button className="btn sm quiet" onClick={() => onChange([...value, { days: 1, time: '09:00' }])}><Icon name="plus" size={18} />Add alert</button></div>
    </div>
  );
}

function IdeasTab({ st, onAdd }: { st: DatesSettings; onAdd: (title: string, type: string) => void }) {
  const named = (t: string) => t.replace('{name}', st.partnerName || PARTNERS[st.partner] || 'Partner');
  const [cat, setCat] = useState('All');
  const cats = ['All', ...new Set(GIFT_IDEAS.map((g) => g.cat))];
  return <>
    <div>
      <h2 className="days-h">Gift and plan ideas</h2>
      <div className="seg seg-scroll" role="group" aria-label="Category">{cats.map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
    </div>
    <div className="idea-grid">
      {GIFT_IDEAS.filter((g) => cat === 'All' || g.cat === cat).map((g) => (
        <div className="idea" key={g.t}><b>{g.t}</b><p>{g.d}</p><div className="cost">{g.cat} · {g.cost}</div></div>
      ))}
    </div>
    <div>
      <h2 className="days-h">Dates worth tracking</h2>
      <div className="group">
        {ADD_IDEAS.filter((a) => !a.couple || st.partner !== 'none').map((a) => (
          <div className="group-row" key={a.title}>
            <div className="grow"><div className="row-title">{named(a.title)}</div><div className="small muted">{a.why}</div></div>
            <button className="btn sm" onClick={() => onAdd(named(a.title), a.type)}>Add</button>
          </div>
        ))}
      </div>
    </div>
  </>;
}

function MessagesTab({ st, dates }: { st: DatesSettings; dates: KeepDate[] }) {
  const toast = useStore((s) => s.toast);
  const [occ, setOcc] = useState('birthday');
  const [v, setV] = useState(0);
  const ann = dates.find((d) => d.type === 'anniversary' && d.know_year);
  const years = ann ? `${new Date().getFullYear() - Number(ann.date.slice(0, 4))} years` : 'All these years';
  const tpl = TEMPLATES[occ];
  const fill = (x: string) => x.replace(/\{name\}/g, st.partnerName || 'you').replace(/\{me\}/g, st.myName || '').replace(/\{years\}/g, years).trim();
  const body = fill(tpl.bodies[v % tpl.bodies.length]);
  const canShare = typeof navigator.share === 'function';
  return <>
    <div className="seg seg-scroll" role="group" aria-label="Occasion">
      {Object.entries(TEMPLATES).map(([k, t]) => <button key={k} aria-pressed={occ === k} onClick={() => { setOcc(k); setV(0); }}>{t.label}</button>)}
    </div>
    <div className="group"><div className="group-row message-body">{body}</div></div>
    <div className="row-actions">
      {tpl.bodies.length > 1 && <button className="btn sm" onClick={() => setV(v + 1)}>Another version</button>}
      <button className="btn sm" onClick={() => { navigator.clipboard.writeText(body); toast('Copied the message'); }}><Icon name="copy" size={18} />Copy</button>
      {canShare && <button className="btn sm primary" onClick={() => navigator.share({ text: body }).catch(() => undefined)}><Icon name="share" size={18} />Share</button>}
    </div>
    {!st.partnerName && <p className="small faint" style={{ margin: 0 }}>Add names in Set up to personalise these.</p>}
  </>;
}

function SetupTab({ st, setSt, onAdd }: { st: DatesSettings; setSt: (p: Partial<DatesSettings>) => void; onAdd: (t: string, type: string) => void }) {
  const toggle = (id: string, on: boolean) => setSt({
    enabledSpecial: on ? [...new Set([...st.enabledSpecial, id])] : st.enabledSpecial.filter((x) => x !== id),
    disabledSpecial: on ? st.disabledSpecial.filter((x) => x !== id) : [...new Set([...st.disabledSpecial, id])],
  });
  return <>
    <div className="group">
      <div className="group-row"><span className="grow">Who you celebrate<span className="small muted" style={{ display: 'block' }}>Turns on the matching couple days</span></span>
        <select className="select" value={st.partner} aria-label="Who you celebrate" onChange={(e) => setSt({ partner: e.target.value as Partner })}>
          {Object.entries(PARTNERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {st.partner !== 'none' && <div className="group-row"><span className="grow">Their name</span><input className="input" defaultValue={st.partnerName} placeholder="Name" aria-label="Their name" onBlur={(e) => setSt({ partnerName: e.target.value.trim() })} /></div>}
      <div className="group-row"><span className="grow">Your name<span className="small muted" style={{ display: 'block' }}>Signs the message templates</span></span><input className="input" defaultValue={st.myName} placeholder="Name" aria-label="Your name" onBlur={(e) => setSt({ myName: e.target.value.trim() })} /></div>
    </div>
    {st.partner !== 'none' && (
      <div className="group">
        {[[`${st.partnerName || 'Their'}${st.partnerName ? "'s" : ''} birthday`, 'birthday'], ['Our anniversary', 'anniversary']].map(([t, type]) => (
          <div className="group-row" key={type}><span className="grow">{t}</span><button className="btn sm" onClick={() => onAdd(t, type)}>Add</button></div>
        ))}
      </div>
    )}
    <div>
      <h2 className="group-h">Alerts for your dates</h2>
      <AlertsEditor value={st.dateAlerts} onChange={(dateAlerts) => setSt({ dateAlerts })} />
    </div>
    <div>
      <h2 className="group-h">Alerts for special days</h2>
      <AlertsEditor value={st.specialAlerts} onChange={(specialAlerts) => setSt({ specialAlerts })} />
    </div>
    <div>
      <h2 className="group-h">Special days to follow</h2>
      <div className="group">
        {SPECIAL_DAYS.map((d) => {
          const on = specialEnabled(d.id, d.for, st);
          return (
            <div className="group-row" key={d.id}>
              <div className="grow"><div className="row-title">{d.name}</div><div className="small muted">{d.cat} · {d.about}</div></div>
              <Switch label={d.name} checked={on} onChange={(v) => toggle(d.id, v)} />
            </div>
          );
        })}
      </div>
    </div>
  </>;
}
