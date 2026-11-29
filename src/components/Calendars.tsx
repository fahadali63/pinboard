import { useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { createFeed, removeFeed, feedUrl, webcalUrl, googleAddUrl, testCalendar, refreshCalendars, useCalendarEvents, CAL_COLORS, type CalEvent } from '../lib/calendar';

/** Settings → Calendars: Pinboard in your calendar app, and your calendars in Pinboard. */
export function CalendarSettings() {
  const s = useStore();
  const p = s.profile!;
  const token = p.settings.calendarFeed ?? null;
  const cals = p.settings.calendars ?? [];
  const { errors } = useCalendarEvents();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [addErr, setAddErr] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  if (s.guest) {
    return (
      <div>
        <h2>Calendars</h2>
        <div className="group"><div className="group-row"><Icon name="calendar" /><span className="grow">Connect your calendar<span className="small muted" style={{ display: 'block' }}>Sign in to see reminders in your calendar app, and your events in Pinboard.</span></span>
          <button className="btn sm primary" onClick={() => s.leaveGuest()}>Sign in</button></div></div>
      </div>
    );
  }

  const turnOn = async () => {
    setBusy(true);
    try { const t = await createFeed(p.id); await s.updateSettings({ calendarFeed: t }); s.toast('Done. Your calendar link is ready.'); }
    catch (e) { s.toast(`Couldn't make the link: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await removeFeed(p.id); await s.updateSettings({ calendarFeed: null }); s.toast('Calendar link turned off. Calendars that used it stop updating.'); }
    catch (e) { s.toast((e as Error).message); } finally { setBusy(false); }
  };
  const addCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddErr(null); setBusy(true);
    try {
      const n = await testCalendar(url);
      const id = crypto.randomUUID().slice(0, 8);
      const color = CAL_COLORS[cals.length % CAL_COLORS.length];
      await s.updateSettings({ calendars: [...cals, { id, name: name.trim() || 'Calendar', url: url.trim(), color }] });
      setName(''); setUrl('');
      refreshCalendars(true);
      s.toast(`Connected. ${n} ${n === 1 ? 'event' : 'events'} in the next month.`);
    } catch (err) { setAddErr((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <div>
      <h2>Calendars</h2>
      <div className="group">
        <div className="group-row"><Icon name="calendar" /><span className="grow">Show Pinboard in your calendar<span className="small muted" style={{ display: 'block' }}>Reminders with a time, and your Dates, in Google Calendar, Apple Calendar or Outlook. Updates by itself.</span></span>
          <button className={`btn sm ${token ? '' : 'primary'}`} disabled={busy} onClick={token ? turnOff : turnOn}>{token ? 'Turn off' : 'Turn on'}</button></div>
        {token && <>
          <div className="group-row cal-actions">
            <a className="btn sm primary" href={googleAddUrl(token)} target="_blank" rel="noreferrer noopener">Add to Google Calendar</a>
            <a className="btn sm" href={webcalUrl(token)}>Apple or Outlook</a>
            <button className="btn sm" onClick={() => { navigator.clipboard.writeText(feedUrl(token)); s.toast('Copied the calendar link'); }}><Icon name="copy" size={16} />Copy link</button>
            <button className="btn sm quiet" disabled={busy} onClick={turnOn}>New link</button>
          </div>
          <div className="group-row"><span className="grow small muted">Anyone with this link can see your reminder titles, times and dates, nothing else. Keep it private. New link stops the old one working.</span></div>
        </>}
      </div>

      <div className="group" style={{ marginTop: 12 }}>
        <div className="group-row"><Icon name="inbox" /><span className="grow">Show your calendars in Pinboard<span className="small muted" style={{ display: 'block' }}>Today's events appear on the Board and in Today, next to your reminders. Read-only.</span></span></div>
        {cals.map((c) => {
          const err = errors.find((x) => x.id === c.id)?.error;
          return (
            <div className="group-row" key={c.id}>
              <span className="cal-dot" style={{ background: c.color }} aria-hidden="true" />
              <span className="grow">{c.name}<span className={`small ${err ? 'error-text' : 'muted'}`} style={{ display: 'block' }}>{err ?? new URL(c.url.replace(/^webcal:/i, 'https:')).hostname}</span></span>
              <button className="btn sm danger" onClick={async () => { await s.updateSettings({ calendars: cals.filter((x) => x.id !== c.id) }); refreshCalendars(true); }}>Remove</button>
            </div>
          );
        })}
        <form className="group-row cal-add" onSubmit={addCalendar}>
          <label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Work" maxLength={40} /></label>
          <label className="field"><span>Private iCal address</span><input className="input" required value={url} onChange={(e) => { setUrl(e.target.value); setAddErr(null); }} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" inputMode="url" autoComplete="off" /></label>
          {addErr && <p className="form-error" role="alert">{addErr}</p>}
          <div className="cal-add-foot">
            <button type="button" className="btn sm quiet" onClick={() => setShowHelp(!showHelp)} aria-expanded={showHelp}>Where do I find it?</button>
            <button className="btn sm primary" type="submit" disabled={busy || !url.trim()}>{busy ? 'Checking' : 'Connect'}</button>
          </div>
          {showHelp && (
            <ul className="plain-list cal-help">
              <li><b>Google Calendar</b> (on a computer): Settings, pick the calendar under "Settings for my calendars", Integrate calendar, copy "Secret address in iCal format".</li>
              <li><b>Apple iCloud</b>: Calendar app, tap ⓘ next to the calendar, turn on Public Calendar, Share Link.</li>
              <li><b>Outlook</b>: Settings, Calendar, Shared calendars, Publish a calendar, "Can view all details", copy the ICS link.</li>
              <li>The address is stored in your account only and is read by the Pinboard server, never shared.</li>
            </ul>
          )}
        </form>
      </div>
    </div>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const eventTime = (e: CalEvent) => (e.allDay ? 'All day' : `${time(e.start)} – ${time(e.end)}`);

/** Today's events in the Today list, read-only. */
export function TodayEvents({ events }: { events: CalEvent[] }) {
  if (!events.length) return null;
  return (
    <>
      <div className="rem-group-title">Calendar</div>
      <div className="rem-group">
        {events.map((e, i) => (
          <div className="rem-row cal-row" key={i}>
            <span className="cal-bar" style={{ background: e.color }} aria-hidden="true" />
            <div className="rem-body">
              <span className="rem-title">{e.title}</span>
              <span className="rem-sub"><span><Icon name="clock" />{eventTime(e)}</span><span>{e.calendar}</span>{e.location && <span>{e.location}</span>}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
