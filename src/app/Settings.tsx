import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProfileSettings } from '../../shared/types';
import { guessTimezone } from '../../shared/time';
import { docToPlain } from '../../shared/doc';
import { api, ApiError } from '../lib/api';
import { connectGoogle, disconnectGoogle, useGoogle } from '../lib/google';
import { feedUrl, googleAddUrl, refreshCalendars, setFeed, testCalendar, webcalUrl } from '../lib/calendar';
import { createPassword, decryptNote, encryptNote, forgetKey, isUnlocked, unlock } from '../lib/crypto';
import { download } from '../lib/device';
import { applyRestore, makeBackup, parseBackup, planRestore, type LockCheck } from '../lib/backup';
import { localFiles } from '../lib/files';
import { bio } from '../lib/native';
import { toMarkdown } from '../lib/markdown';
import { alertReach, alertState, disableAlerts, enableAlerts, type AlertState } from '../lib/notify';
import { desktop, deviceWord, isAndroid, isMac, isNative, SITE, VERSION } from '../lib/platform';
import { back, go, me, saveProfile, saveSettings, signOut, state, sync, toast, useStore, waitingNames, write, type Me } from '../lib/store';
import { cityOf, clock, fmtSize, initials, plural, relDay, timeOf } from '../lib/format';
import { Banner, confirm, Field, Icon, IB, Link, openMenu, Pane, prompt, Row, Seg, Switch, useWide } from './ui';
import { Logo, Mark, Sticker, type IconName } from './art';
import { TopBar } from './Board';
import { ensureKey } from './notes/helpers';

export const PAGES: [string, string, IconName][] = [['account', 'Account', 'user'], ['appearance', 'Appearance', 'palette'], ['notifications', 'Notifications', 'bell'], ['password', 'Notes password', 'lock'], ['calendars', 'Calendars', 'calendar'], ['data', 'Your data', 'cloud']];

export function Settings({ root }: { root?: boolean }) {
  const { path } = useStore((s) => s.route);
  const wide = useWide();
  if (root) return <Menu />;
  const page = path[1] ?? (wide ? 'account' : '');
  const P = { account: Account, appearance: Appearance, notifications: Notifications, password: Password, calendars: Calendars, data: Data }[page];
  return P ? <P /> : <Menu />;
}
export function Page({ title, sub, to = 'settings', children, end }: { title: string; sub?: string; to?: string; children: ReactNode; end?: ReactNode }) {
  const wide = useWide();
  return <div className="in">{wide ? <div className="phead"><div><h1 className="h-xl">{title}</h1>{sub && <p>{sub}</p>}</div>{end}</div> : <><div className="mbar"><IB icon="chevron-left" label="Back" onClick={() => back(to)} /><h1 className="h3">{title}</h1>{end ?? <span />}</div>{sub && <p className="muted" style={{ padding: '0 4px' }}>{sub}</p>}</>}{children}</div>;
}
const Card = ({ children }: { children: ReactNode }) => <div className="card rows" style={{ paddingBlock: 4 }}>{children}</div>;
const syncedText = (s: ReturnType<typeof state>) => (s.expired ? 'Signed out. Tap to sign in again' : s.syncError ? "Couldn't sync yet" : s.syncing ? 'Backing up…' : s.lastSync ? (Date.now() - s.lastSync < 90e3 ? 'Backed up just now' : `Backed up at ${timeOf(new Date(s.lastSync))}`) : 'Backed up');

function Profile() {
  const s = useStore();
  const name = s.profile.display_name || s.session?.user.name || 'You';
  const u = s.session?.user;
  return <button className="next" style={{ minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: 14 }} onClick={() => go(u && !s.expired ? 'settings/account' : 'signin')}><span className="avatar" style={{ width: 54, height: 54, fontSize: 17 }}>{u ? initials(name === 'You' ? u.email : name) : <Icon name="user" />}</span><span className="grow"><b className="h3" style={{ display: 'block' }}>{u ? name : 'Only on this device'}</b><span className="small ell" style={{ display: 'block', color: '#c5c9be' }}>{u ? u.email : 'Sign in to back up and sync'}</span>{u && <span className="small" style={{ color: s.syncError || s.expired ? '#ffc2ba' : 'var(--volt)' }}>{syncedText(s)}</span>}</span><Icon name="chevron-right" /></button>;
}
function Menu() {
  const owner = useStore((s) => s.session?.user.owner);
  const calendars = useStore((s) => s.profile.settings.calendars?.length ?? 0);
  const tiles: [string, string, IconName, string, string?][] = [['settings/appearance', 'Appearance', 'palette', 'lilac'], ['settings/notifications', 'Notifications', 'bell', 'yellow'], ['settings/calendars', 'Calendars', 'calendar', 'blue', calendars ? `${calendars} connected` : undefined], ['dates/setup', 'Special days', 'gift', 'peach'], ['settings/password', 'Notes password', 'lock', 'green'], ['settings/data', 'Your data', 'cloud', 'sand'], ['help', 'Help', 'help', 'white'], ['about', 'About', 'info', 'white', `Version ${VERSION}`]];
  return (
    <div className="in"><TopBar sub="Make it yours" title="Settings" /><Profile />
      <Pane><div className="tiles">{tiles.map(([to, l, i, c, sub]) => <Link key={to} to={to} className={`paper-${c}`}><Icon name={i} size={22} /><span><b>{l}</b>{sub && <small>{sub}</small>}</span></Link>)}</div>{owner && <Card><Row icon="activity" title="Control center" to="control" /></Card>}</Pane></div>
  );
}

function Account() {
  const s = useStore();
  const wide = useWide();
  const tz = s.profile.timezone;
  const [name, setName] = useState(s.profile.display_name ?? s.session?.user.name ?? '');
  const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [tz];
  const out = async () => {
    const wait = s.waiting;
    if (await confirm({ title: 'Sign out?', icon: 'logout', text: wait ? `${plural(wait, 'change')} on this ${deviceWord} never reached your account and will be lost: ${waitingNames().slice(0, 3).join(', ')}.` : `Your board stays safe in your account. It is removed from this ${deviceWord}.`, ok: 'Sign out', danger: !!wait })) await signOut();
  };
  return (
    <Page title="Account" sub={wide ? 'Who you are on Pinboard.' : undefined}>
      {wide && <Profile />}
      <div className={wide ? 'grid2' : 'col gap16'}><div className="card big col gap16"><Field label="Your name" hint="Used to greet you.">{(id) => <input id={id} className="input" style={{ background: 'var(--surface-2)' }} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== (s.profile.display_name ?? '') && saveProfile({ display_name: name.trim() || null })} />}</Field>
        <Field label="Time zone" hint={tz !== guessTimezone() ? <>This {deviceWord} is in {cityOf(guessTimezone())}. <button style={{ textDecoration: 'underline' }} onClick={() => saveProfile({ timezone: guessTimezone() })}>Use that</button></> : 'Decides when “9 AM” is.'}>{(id) => <select id={id} className="input" style={{ backgroundColor: 'var(--surface-2)' }} value={tz} onChange={(e) => saveProfile({ timezone: e.target.value })}>{[...new Set([tz, ...zones])].map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>}</Field></div>
        <div className="col gap12"><Card>{s.session ? <><Row icon="mail" title="Email" sub={s.session.user.email} /><Row icon="cloud" title="Sync now" sub={syncedText(s)} onClick={() => void sync()} /></> : <Row icon="cloud" title="Sign in" sub="Back up this board and open it on other devices" to="signin" />}{s.session?.user.owner && <Row icon="activity" title="Control center" to="control" />}</Card>
          {s.session && <button className="btn" onClick={out}><Icon name="logout" size={18} />Sign out</button>}{wide && <Card><Row icon="help" title="Help" to="help" /><Row icon="info" title="About" value={`Version ${VERSION}`} to="about" /></Card>}</div></div>
    </Page>
  );
}

const PV = { system: ['linear-gradient(105deg,#f4f5f0 50%,#0c0e0b 50%)', '#fff', '#232620'], light: ['#f4f5f0', '#fff', '#ede6ff'], dark: ['#0c0e0b', '#232620', '#2a2145'] } as const;
function Appearance() {
  const st = useStore((s) => s.profile.settings);
  const wide = useWide();
  return (
    <Page title="Appearance"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <div className="themes" role="radiogroup" aria-label="Theme">{(['system', 'light', 'dark'] as const).map((t) => <button key={t} role="radio" aria-checked={(st.theme ?? 'system') === t} onClick={() => saveSettings({ theme: t })}><span className="pv" style={{ background: PV[t][0] }}><i /><i style={{ background: PV[t][1] }} /><i style={{ background: PV[t][2] }} /><i style={{ background: PV[t][2] }} /><i style={{ background: PV[t][1] }} /></span>{{ system: 'Automatic', light: 'Light', dark: 'Dark' }[t]}<span className="radio" /></button>)}</div>
      <Card><div className="item"><span className="tile"><Icon name="moon" size={18} /></span><span className="tx"><b>Pure black</b><span>Saves battery on OLED screens in dark mode</span></span><Switch label="Pure black" on={!!st.amoled} set={(v) => saveSettings({ amoled: v })} /></div></Card></div>
      <div className="col gap16"><div className="field"><span className="lab">Notes on your Board</span><Seg label="Notes on your Board" value={st.notesView ?? 'grid'} set={(v) => saveSettings({ notesView: v })} options={[{ v: 'grid', l: 'Cards' }, { v: 'list', l: 'List' }]} /></div>
        {!isNative && <div className="field"><span className="lab">Tab icon</span><div className="themes" role="radiogroup" aria-label="Tab icon">{(['ink', 'paper', 'volt'] as const).map((k) => <button key={k} role="radio" aria-checked={(st.appIcon ?? 'ink') === k} onClick={() => saveSettings({ appIcon: k })}><span style={{ display: 'grid', placeItems: 'center', width: 72, height: 72, borderRadius: 20, background: { ink: '#141612', paper: '#fff', volt: '#cbee5b' }[k], boxShadow: (st.appIcon ?? 'ink') === k ? '0 0 0 3px var(--canvas), 0 0 0 5px var(--text)' : 'inset 0 0 0 1px var(--line)' }}><span data-theme={k === 'ink' ? undefined : 'light'} style={k === 'paper' ? { ['--stem' as string]: '#141612' } : undefined}><Mark size={40} on={k === 'volt' ? 'volt' : k === 'ink' ? 'dark' : 'surface'} /></span></span>{k[0].toUpperCase() + k.slice(1)}</button>)}</div></div>}</div></div></Page>
  );
}

function Notifications() {
  const st = useStore((s) => s.profile.settings);
  const signedIn = useStore((s) => !!s.session);
  const wide = useWide();
  const [on, setOn] = useState<AlertState | null>(null);
  const [reach, setReach] = useState('open');
  const [login, setLogin] = useState<boolean | null>(null);
  const look = () => { void alertState().then(setOn); void alertReach().then(setReach); };
  useEffect(() => { look(); void desktop?.openAtLogin().then(setLogin); }, []);
  const q = st.quiet ?? { on: false, from: '22:00', to: '07:00' };
  const put = (p: Partial<ProfileSettings>) => saveSettings(p);
  const time = (v: string, set: (x: string) => void, l: string) => <input type="time" className="input" aria-label={l} style={{ width: 148, minHeight: 42, padding: '4px 12px', background: 'var(--surface-2)' }} value={v} onChange={(e) => e.target.value && set(e.target.value)} />;
  return (
    <Page title="Notifications"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <Card><div className="item"><span className="tile brand"><Icon name="bell" size={18} /></span><span className="tx"><b>On this {deviceWord}</b><span>{on === 'on' ? { closed: 'Works with Pinboard closed', tray: 'Works while Pinboard is in the tray', open: 'Works while Pinboard is open in a tab' }[reach] : on === 'denied' ? `Blocked in your ${isAndroid ? 'phone' : 'browser'} settings` : on === 'needs-install' ? 'Add Pinboard to your Home Screen first' : on === 'unsupported' ? "This browser can't show alerts" : 'Off'}</span></span><Switch label={`Alerts on this ${deviceWord}`} on={on === 'on'} disabled={!on || on === 'unsupported' || on === 'needs-install' || on === 'denied'} set={async (v) => { if (v) await enableAlerts(); else await disableAlerts(); look(); }} /></div>
        {login !== null && <div className="item"><span className="tile"><Icon name="zap" size={18} /></span><span className="tx"><b>Open when I log in</b><span>Starts quietly, so alerts never wait for you</span></span><Switch label="Open when I log in" on={login} set={(v) => void desktop!.openAtLogin(v).then(setLogin)} /></div>}</Card>
      {on === 'on' && reach === 'open' && <Banner tone="info">{signedIn ? 'Closed-app alerts are not set up on this Pinboard yet. The Android and desktop apps have them.' : 'To get alerts with the tab closed, sign in or use the Android or desktop app.'}</Banner>}
      <Card><div className="item"><span className="tile"><Icon name="clock" size={18} /></span><span className="tx"><b>Default time</b><span>When you give a day but no time</span></span>{time(st.defaultTime ?? '09:00', (v) => put({ defaultTime: v }), 'Default time')}</div>
        <Row icon="timer" title="Snooze" value={(st.snoozeMinutes ?? 60) >= 60 ? plural((st.snoozeMinutes ?? 60) / 60, 'hour') : `${st.snoozeMinutes} minutes`} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 3 }, [10, 30, 60, 120, 180].map((m) => ({ label: m >= 60 ? plural(m / 60, 'hour') : `${m} minutes`, checked: (st.snoozeMinutes ?? 60) === m, run: () => put({ snoozeMinutes: m }) })))} /></Card></div>
      <div className="col gap16"><Card><div className="item"><span className="tile"><Icon name="moon" size={18} /></span><span className="tx"><b>Quiet hours</b><span>{q.on ? `Alerts wait until ${clock(q.to)}` : 'Hold alerts back at night'}</span></span><Switch label="Quiet hours" on={q.on} set={(v) => put({ quiet: { ...q, on: v } })} /></div>{q.on && <div className="item"><span className="tx">From</span>{time(q.from, (v) => put({ quiet: { ...q, from: v } }), 'Quiet from')}</div>}{q.on && <div className="item"><span className="tx">Until</span>{time(q.to, (v) => put({ quiet: { ...q, to: v } }), 'Quiet until')}</div>}</Card>
        <Card>{([['pushReminders', 'All alerts', 'Reminders and dates, on every device'], ['dateAlerts', 'My dates', 'Birthdays and dates you added'], ['specialAlerts', 'Special days', 'The days you switched on in Dates']] as const).map(([k, a, b]) => <div key={k} className="item"><span className="tx"><b>{a}</b><span>{b}</span></span><Switch label={a} on={st[k] !== false} set={(v) => put({ [k]: v })} /></div>)}</Card></div></div></Page>
  );
}

function Password() {
  const check = useStore((s) => s.profile.settings.lockCheck);
  const locked = useStore((s) => s.notes.filter((n) => n.locked).length);
  const [open, setOpen] = useState(isUnlocked());
  const [finger, setFinger] = useState({ ready: false, saved: false });
  useEffect(() => { void bio.state().then(setFinger); }, []);
  const setTouch = async (on: boolean) => {
    if (!on) { await bio.clear(); setFinger({ ...finger, saved: false }); return; }
    const p = await prompt({ title: 'Notes password', text: 'Type it once. After that your fingerprint or face opens locked notes on this phone.', secret: true, ok: 'Turn on' });
    if (!p) return;
    if (!(await unlock(p, check!))) { toast('Wrong password.'); return; }
    setOpen(true);
    try { await bio.save(p); setFinger({ ...finger, saved: true }); toast('Fingerprint unlock is on.', undefined, 'check'); } catch { toast('That was not turned on. Try again.'); }
  };
  async function change() {
    const old = await prompt({ title: 'Current notes password', secret: true, ok: 'Next' });
    if (!old) return;
    if (!(await unlock(old, check!))) { toast('Wrong password.'); return; }
    const rows: { id: string; data: unknown }[] = [];
    try { for (const n of state().notes) if (n.locked && n.cipher) rows.push({ id: n.id, data: await decryptNote(n.cipher) }); }
    catch { toast('One locked note could not be read, so nothing was changed.'); return; }
    const a = await prompt({ title: 'New notes password', secret: true, ok: 'Next', placeholder: 'At least 4 characters' });
    if (!a || a.length < 4) { if (a) toast('Use at least 4 characters.'); return; }
    if ((await prompt({ title: 'Type it once more', secret: true, ok: 'Change' })) !== a) { toast("Those didn't match. Nothing was changed."); return; }
    const lockCheck = await createPassword(a);
    // The new password and every re-encrypted note are saved together.
    const changes = await Promise.all(rows.map(async (r) => ({ t: 'notes' as const, id: r.id, patch: { cipher: await encryptNote(r.data) } })));
    write([{ t: 'profile', id: 'me', patch: { settings: { ...state().profile.settings, lockCheck } } }, ...changes]);
    if (finger.saved) { await bio.clear(); setFinger({ ...finger, saved: false }); }
    toast('Password changed.', undefined, 'check'); setOpen(true);
  }
  return <Page title="Notes password"><div className="empty" style={{ paddingBottom: 6 }}><Sticker badge="lock" pin={false} /><h2 className="h2">{check ? 'Your notes password is set' : 'Lock what is private'}</h2><p>{check ? `${plural(locked, 'note')} locked with it.` : 'One password for all your locked notes. Make it once, then lock any note from its menu.'}</p></div>
    <div style={{ maxWidth: 460, width: '100%', margin: '0 auto' }} className="col gap12">{check ? <Card><Row icon="key" title="Change password" onClick={() => void change()} />{finger.ready && <Row icon="fingerprint" title="Fingerprint or face" sub="Opens locked notes on this phone" end={<Switch label="Fingerprint or face" on={finger.saved} set={(v) => void setTouch(v)} />} />}{open && <Row icon="lock" title="Lock all now" sub="Asks for the password again" onClick={() => { forgetKey(); setOpen(false); toast('Locked.', undefined, 'check'); }} />}</Card> : <button className="btn volt" onClick={async () => { if (await ensureKey()) { setOpen(true); toast('Password set.', undefined, 'check'); } }}>Make a password</button>}<Banner tone="warn" icon="triangle-alert">Nobody can reset it, not even us. If you forget it, the notes stay locked for good.</Banner></div></Page>;
}

function GoogleCard() {
  const g = useGoogle();
  const [busy, setBusy] = useState(false);
  if (!g?.ready && !g?.connected) return null;
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  const names = { calendar: 'Calendar', tasks: 'Tasks', mail: 'Gmail' };
  const off = async () => { if (await confirm({ title: 'Disconnect Google?', text: 'Your calendar, tasks and email leave Pinboard. Nothing changes in Google.', ok: 'Disconnect' })) await run(async () => { await disconnectGoogle(); toast('Google is disconnected.', undefined, 'check'); }); };
  return <div className="card big col gap12"><div className="row"><span className="tile brand"><Icon name="link" size={18} /></span><b className="h3">Google on your Dashboard</b></div>
    {g.connected ? <><p className="small">Connected{g.email ? ` as ${g.email}` : ''}: {g.parts.map((p) => names[p]).join(', ')}.</p><div className="two"><button className="btn line" disabled={busy} onClick={() => void run(connectGoogle)}>Change</button><button className="btn line" disabled={busy} onClick={() => void off()}>Disconnect</button></div></>
      : <button className="btn volt" disabled={busy} onClick={() => void run(connectGoogle)}>{g.ended ? 'Connect again' : 'Connect Google'}</button>}
    <p className="hint">Pinboard reads your events, and who sent an email, its subject and its date. It can't open the text of an email. It can tick off Google Tasks. None of it is stored or sent to Gemini.</p></div>;
}

function Calendars() {
  const st = useStore((s) => s.profile.settings);
  const session = useStore((s) => s.session);
  const wide = useWide();
  const cals = st.calendars ?? [], feed = st.calendarFeed;
  const [url, setUrl] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  if (!session) return <Page title="Calendars"><div className="empty" style={{ flex: 1 }}><Sticker a="var(--p-blue)" badge="calendar" /><h2 className="h2">Calendars need an account</h2><p>The link between Pinboard and your calendar runs on our side, so it needs to know which board is yours.</p><button className="btn volt" onClick={() => go('signin')}>Sign in</button><p className="small">You can still add any single date to your calendar from its page.</p></div></Page>;
  const turn = async (on: boolean) => { setBusy(true); try { saveSettings({ calendarFeed: await setFeed(on) }); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const n = await testCalendar(url.trim()); saveSettings({ calendars: [...cals, { id: crypto.randomUUID(), name: name.trim() || 'Calendar', url: url.trim(), color: ['blue', 'lilac', 'peach', 'green'][cals.length % 4] }] }); setUrl(''); setName(''); refreshCalendars(true); toast(`Connected. ${plural(n, 'event')} in the next month.`, undefined, 'check'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <Page title="Calendars" sub="See Pinboard in your calendar, and your calendar in Pinboard."><div className={wide ? 'grid2' : 'col gap16'}>
      <GoogleCard />
      <div className="card big col gap12"><div className="row"><span className="tile brand"><Icon name="share" size={18} /></span><span className="grow"><b className="h3">Pinboard in your calendar</b></span><Switch label="Share to my calendar" on={!!feed} disabled={busy} set={turn} /></div><p className="muted small">Your reminders and dates show up in Google, Apple or Outlook, and stay up to date.</p>
        {feed && <><div className="two"><a className="btn volt" href={googleAddUrl(feed)} target="_blank" rel="noopener noreferrer">Add to Google</a><a className="btn" href={webcalUrl(feed)}>Apple or Outlook</a></div><button className="btn line" onClick={() => { void navigator.clipboard.writeText(feedUrl(feed)); toast('Link copied.', undefined, 'check'); }}><Icon name="copy" size={17} />Copy the private link</button><p className="hint">Anyone with this link can read your reminders. Turning it off stops the link for good. Google can take a few hours to refresh.</p></>}</div>
      <div className="card big col gap12"><div className="row"><span className="tile brand"><Icon name="calendar" size={18} /></span><b className="h3">Your calendars in Schedule</b></div>
        {!!cals.length && <div className="rows">{cals.map((c) => <div key={c.id} className="item"><i className="dotc" style={{ color: `var(--list-${c.color ?? 'blue'})`, width: 12, height: 12 }} /><span className="tx"><b>{c.name}</b></span><IB icon="trash" label={`Remove ${c.name}`} tone="bare" size="sm" onClick={() => { saveSettings({ calendars: cals.filter((x) => x.id !== c.id) }); }} /></div>)}</div>}
        <form className="col gap12" onSubmit={add}><Field label="Private calendar address" bad={err}>{(id) => <input id={id} className="input" style={{ background: 'var(--surface-2)' }} placeholder="https://… .ics" value={url} onChange={(e) => { setUrl(e.target.value); setErr(''); }} />}</Field><Field label="Name">{(id) => <input id={id} className="input" style={{ background: 'var(--surface-2)' }} placeholder="Work" value={name} onChange={(e) => setName(e.target.value)} />}</Field><button className="btn volt" disabled={busy || !url.trim()}>{busy ? 'Checking…' : 'Connect'}</button></form>
        <details><summary className="small muted" style={{ cursor: 'pointer' }}>Where do I find the address?</summary><ul className="small muted" style={{ marginTop: 8, display: 'grid', gap: 6 }}><li><b>Google:</b> on a computer, Settings, your calendar, “Secret address in iCal format”.</li><li><b>Apple:</b> Calendar, share the calendar, Public Calendar, copy the link.</li><li><b>Outlook:</b> on the web, Settings, Shared calendars, Publish, copy the ICS link.</li></ul></details></div></div></Page>
  );
}

function Data() {
  const s = useStore();
  const wide = useWide();
  const [info, setInfo] = useState<Me | null>(null);
  const [local, setLocal] = useState<Record<string, number>>({});
  useEffect(() => { if (s.session && !s.expired) void me().then(setInfo); void localFiles().then((f) => { const o: Record<string, number> = {}; for (const x of f) o[x.kind] = (o[x.kind] ?? 0) + x.size; setLocal(o); }); }, []);
  const used = info ? info.storage.used as Record<string, number> : local;
  const total = Object.values(used).reduce((a, b) => a + b, 0), limit = info?.storage.limit;
  const [busy, setBusy] = useState<'export' | 'restore' | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const kinds = [['scan', 'Scans', 'var(--volt)'], ['image', 'Photos', 'var(--list-peach)'], ['audio', 'Recordings', 'var(--list-lilac)'], ['file', 'Files', 'var(--list-blue)']] as const;
  async function exportAll(kind: 'json' | 'md') {
    let notes = state().notes.filter((n) => !n.trashed_at);
    if (notes.some((n) => n.locked) && await confirm({ title: 'Include locked notes?', text: 'They would be readable in the file.', ok: 'Include', cancel: 'Leave out' }) && await ensureKey()) notes = await Promise.all(notes.map(async (n) => (n.locked && n.cipher ? { ...n, content: (await decryptNote<{ content: NonNullable<typeof n.content> }>(n.cipher)).content } : n)));
    const day = new Date().toISOString().slice(0, 10);
    if (kind === 'json') {
      setBusy('export');
      try {
        const { blob, left } = await makeBackup(notes.map((n) => ({ ...n, plain: n.locked && n.content ? docToPlain(n.content) : n.plain })));
        await download(blob, `pinboard-${day}.json`);
        if (left) toast(`${plural(left, 'file')} did not fit or could not be fetched, and ${left === 1 ? 'is' : 'are'} not in the backup.`);
      } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
    }
    else await download(new Blob([notes.map((n) => (n.content ? toMarkdown(n.content) : `# ${n.title}\n\n(Locked)\n`)).join('\n\n---\n\n')], { type: 'text/markdown' }), `pinboard-notes-${day}.md`);
  }
  async function restore(file: File) {
    setBusy('restore');
    try {
      if (file.size > 400_000_000) throw new Error('That file is too big to open here.');
      const b = parseBackup(await file.text());
      const plan = planRestore(b);
      if (!plan.put.length) { toast('Everything in that file is already here.', undefined, 'check'); return; }
      const n = plan.added, parts = [n.notes && plural(n.notes, 'note'), n.reminders && plural(n.reminders, 'reminder'), n.dates && plural(n.dates, 'date'), n.money && plural(n.money, 'money record')].filter(Boolean).join(', ');
      const text = [parts ? `Adds ${parts}.` : '', plan.updated ? `Brings back a newer version of ${plural(plan.updated, 'thing')}.` : '', plan.same ? `${plan.same} already here stay as they are.` : '', 'Nothing here is deleted.'].filter(Boolean).join(' ');
      if (!(await confirm({ title: 'Restore this backup?', text, ok: 'Restore' }))) return;
      // Locked notes open with the password they were locked with. If this device has another one, they are locked again with it.
      const theirs = b.settings?.lockCheck as LockCheck | null | undefined, mine = state().profile.settings.lockCheck;
      if (plan.locked.length && theirs && JSON.stringify(theirs) !== JSON.stringify(mine)) {
        if (!mine) saveSettings({ lockCheck: { salt: String(theirs.salt), iv: String(theirs.iv), data: String(theirs.data) } });
        else {
          const drop = () => { plan.put = plan.put.filter((p) => !plan.locked.includes(p)); toast(`${plural(plan.locked.length, 'locked note')} left out: they have a different password.`); };
          const p = await prompt({ title: 'Password of the backup', text: 'Its locked notes were locked with another notes password.', secret: true, ok: 'Next' });
          if (!p || !(await unlock(p, theirs))) drop();
          else {
            const open = await Promise.all(plan.locked.map((x) => decryptNote(x.patch.cipher as string)));
            forgetKey();
            if (!(await ensureKey())) drop(); else await Promise.all(plan.locked.map(async (x, i) => { x.patch.cipher = await encryptNote(open[i]); }));
          }
        }
      }
      const undo = await applyRestore(plan);
      toast('Your backup is restored.', { label: 'Undo', run: undo }, 'check');
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  }
  async function erase() {
    if (s.session) {
      const v = await prompt({ title: 'Delete your account?', text: 'Every note, reminder, date and file is deleted from our side and from this device. Type DELETE to go on.', placeholder: 'DELETE', ok: 'Delete' });
      if (v?.toUpperCase() !== 'DELETE') return;
      try { await api('/api/me', undefined, 'DELETE'); await signOut(); toast('Your account is deleted.'); } catch (e) { toast((e as Error).message); }
    } else if (await confirm({ title: 'Erase this board?', text: 'Every note, reminder and date on this device is deleted. There is no backup.', ok: 'Erase', danger: true })) await signOut();
  }
  return (
    <Page title="Your data"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <div className="card big"><div className="sect"><b className="h3">Files</b><span className="small muted">{fmtSize(total)}{limit ? ` of ${fmtSize(limit)}` : ` on this ${deviceWord}`}</span></div><div style={{ display: 'flex', gap: 3, height: 12, marginTop: 14, borderRadius: 9, overflow: 'hidden', background: 'var(--surface-3)' }}>{kinds.map(([k, , c]) => used[k] ? <i key={k} style={{ width: `${Math.max(1.5, (used[k] / (limit ?? total)) * 100)}%`, background: c }} /> : null)}</div><div className="row gap16 wrap small" style={{ marginTop: 14 }}>{kinds.map(([k, l, c]) => <span key={k} className="row gap8"><i className="dotc" style={{ color: c }} />{l}<span className="muted">{used[k] ? fmtSize(used[k]) : '0'}</span></span>)}</div></div>
      <Card><Row icon="cloud" title="Automatic backup" sub={s.session ? syncedText(s) : 'Off. Sign in to turn it on'} {...(s.session ? {} : { to: 'signin' })} />{!!s.waiting && <Row icon="spin" title={`${plural(s.waiting, 'change')} waiting`} sub={waitingNames().slice(0, 2).join(', ')} onClick={() => void sync()} />}</Card></div>
      <div className="col gap16"><Card><Row icon="download" title="Export everything" sub={busy === 'export' ? 'Packing your board…' : 'One file with your notes, photos, scans, reminders and dates'} onClick={() => !busy && void exportAll('json')} /><Row icon="undo" title="Restore from a backup" sub={busy === 'restore' ? 'Opening it…' : 'Choose a file made with Export everything'} onClick={() => !busy && picker.current?.click()} /><Row icon="doc" title="Export notes" sub="Readable in any text editor (Markdown)" onClick={() => void exportAll('md')} /></Card><input ref={picker} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
        <div className="over dangertext">Danger zone</div><Card><Row icon="trash" bad title={s.session ? 'Delete account' : 'Erase this board'} sub="Cannot be undone" onClick={() => void erase()} /></Card></div></div></Page>
  );
}

// ── Control center (owner only) ──

type Ctl = { health: { name: string; ok: boolean; detail: string }[]; limit: number; usage: Record<string, number>; deliveries: { title: string; ok: boolean; at: string }[] };
export function Control() {
  const [d, setD] = useState<Ctl | null>(null), [err, setErr] = useState(''), wide = useWide();
  const load = () => { setErr(''); api<Ctl>('/api/control').then(setD).catch((e: ApiError) => setErr(e.message)); };
  useEffect(load, []);
  const kinds: Record<string, string> = { assist: 'Capture', vision: 'Reading scans and voice', search: 'Smart search' };
  return <Page title="Control center" sub="Only you, the owner, can see this." end={<IB icon="rotate" label="Check again" onClick={load} />}>
    {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}{!d && !err && <div className="card row"><span className="spin" />Checking every service…</div>}
    {d && <div className={wide ? 'grid2' : 'col gap16'}><Card>{d.health.map((h) => <div key={h.name} className="item"><span className={`tile ${h.ok ? 'brand' : 'bad'}`}><Icon name={h.ok ? 'check' : 'triangle-alert'} size={18} /></span><span className="tx"><b>{h.name}</b><span>{h.detail}</span></span></div>)}</Card>
      <div className="col gap16"><div className="card big"><b className="h3">AI use today</b>{Object.entries(kinds).map(([k, l]) => <div key={k} style={{ marginTop: 12 }}><div className="sect small"><span>{l}</span><span className="muted">{d.usage[k] ?? 0} of {d.limit}</span></div><div style={{ height: 8, borderRadius: 9, background: 'var(--surface-3)', marginTop: 6 }}><i style={{ display: 'block', height: 8, borderRadius: 9, background: 'var(--volt)', width: `${Math.min(100, ((d.usage[k] ?? 0) / d.limit) * 100)}%` }} /></div></div>)}</div>
        <Card>{d.deliveries.map((x, i) => <Row key={i} icon={x.ok ? 'bell' : 'triangle-alert'} bad={!x.ok} title={x.title} sub={`${relDay(new Date(x.at))}, ${timeOf(new Date(x.at))}`} value={x.ok ? 'Sent' : 'Failed'} />)}{!d.deliveries.length && <p className="muted small" style={{ padding: '14px 0' }}>No alerts sent yet.</p>}</Card></div></div>}
  </Page>;
}

// ── Help, About, FAQ, Privacy ──

const FAQ: [string, string][] = [
  ['Do I need an account?', 'No. Notes, reminders, dates, scans, drawings and typing into Capture all work without one, on this device. An account adds backup, your other devices, and smarter Capture and search.'],
  ['Does it work offline?', 'Yes. Everything opens and saves on your device first. Changes go to your account when you are connected again.'],
  ['Why did an alert not arrive?', 'Check Settings, Notifications. In a browser without an account, alerts need the tab open. The Android app rings with the app closed. The desktop app rings while it sits in the tray.'],
  ['What can I say to Capture?', '“Remind me to call mum at 6 tomorrow”, “Add milk to Groceries”, “Water plants every Sunday at 8”, “Ayesha\'s birthday is 4 January”, “What is due this week?”. You see what it understood before it saves.'],
  ['How does Pinboard know what a note is about?', 'It reads the words and links in it, on your device, and puts it under a heading such as Recipes, Money or Places and trips. A photo of a bill and a typed bill end up together. If it is wrong, hold the note, choose “What is this about?” and pick another.'],
  ['How do I save things from other apps?', 'In the Android app, tap Share in any app and choose Pinboard. You see what it is and where it goes before it is saved. On a computer, drop a file on Pinboard or paste.'],
  ['How do I share a list?', 'Reminders, Lists, open the list and tap the people icon. Send the invitation link. Whoever joins can add, tick off and delete in that list, and sees nothing else of yours. Both of you need an account.'],
  ['What is Khata?', 'A small book of who owes whom. Add a name, then tap plus for money you will get, or minus for money you have to pay. Pinboard keeps the balance and names each entry: lent, got back, borrowed or paid back. It is private to you and never counts as spending.'],
  ['How do sums in notes work?', 'Type 12 x 450 = and the answer appears. Tap it, or the space next to it, to keep it in the note. Tab does the same. Words in front are fine: Bilal: 470 + 620 - 500 =. You can name values too: rent = 900, then rent x 12 =.'],
  ['I forgot my notes password', 'It is never sent to us, so it cannot be reset. If the note is open on another device where you already unlocked it, remove the lock there. Otherwise the locked text cannot be recovered.'],
  ['Who can read my notes?', 'You. Synced notes are stored in the database of the Pinboard you signed in to, so its owner runs that server. Locked notes are encrypted on your device first and cannot be read there. Smart Capture, scan reading and smart search send that text to Google Gemini.'],
  ['How do I keep a backup?', 'Settings, Your data, Export everything. The file holds your notes, photos, scans, reminders and dates. Restore from a backup, on the same page, brings it back and never deletes anything.'],
  ['How do I get deleted notes back?', 'Board menu, Recently Deleted. Notes stay there for 30 days.'],
];
export function Help({ only }: { only?: boolean }) {
  const [q, setQ] = useState('');
  const wide = useWide();
  const list = FAQ.filter(([a, b]) => `${a} ${b}`.toLowerCase().includes(q.toLowerCase()));
  const mod = isMac ? '⌘' : 'Ctrl';
  return <Page title={only ? 'Questions' : 'Help'} to={state().started ? 'settings' : 'welcome'}><div className="addbar" style={{ maxWidth: 560 }}><span style={{ paddingLeft: 12 }}><Icon name="search" /></span><input aria-label="Search help" placeholder="Search help" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <div className={wide && !only ? 'grid2' : 'col gap16'}><div className="col gap8">{list.map(([a, b]) => <details key={a} className="faq" name="faq"><summary>{a}<Icon name="chevron-down" size={18} /></summary><p>{b}</p></details>)}{!list.length && <p className="muted" style={{ padding: 8 }}>Nothing about that. Ask us below.</p>}</div>
      {!only && <div className="col gap16">{(deviceWord === 'computer') && <div className="card big"><b className="h3">Shortcuts</b><div className="rows" style={{ marginTop: 6 }}>{[[`${mod} K`, 'Search or jump anywhere'], [`${mod} J`, 'Capture'], [`${isMac ? '⌥' : 'Alt'} N`, 'New note'], ['Tab', 'Accept a sum in a note'], ['Esc', 'Close what is open']].map(([k, l]) => <div key={l} className="item" style={{ minHeight: 44 }}><span className="tx">{l}</span><span className="kbd">{k}</span></div>)}</div></div>}
        <Card><Row icon="chat" title="Report a problem or ask" sub="On GitHub" onClick={() => window.open('https://github.com/fahadali63/pinboard/issues', '_blank', 'noopener')} /><Row icon="shield" title="Privacy" to="privacy" /></Card></div>}</div></Page>;
}
export function About() {
  return <Page title="About" to={state().started ? 'settings' : 'welcome'}><div className="empty" style={{ gap: 14 }}><img src="/icons/app-icon-192.png" alt="" width={92} height={92} style={{ borderRadius: 26, boxShadow: 'var(--e2)' }} /><Logo size={34} /><p className="serif" style={{ fontSize: 26, lineHeight: '30px', color: 'var(--text)' }}>Everything you keep, held by one pin.</p><p className="small">Version {VERSION}</p></div>
    <div style={{ maxWidth: 480, width: '100%', margin: '0 auto' }}><Card>{!isNative && <Row icon="download" title="Get the apps" sub="Android, Windows, Mac and Linux" onClick={() => window.open('https://github.com/fahadali63/pinboard/releases/latest', '_blank', 'noopener')} />}<Row icon="globe" title="Website" onClick={() => window.open(`${SITE}/?site`, '_blank', 'noopener')} /><Row icon="star" title="Source code" sub="Public on GitHub" onClick={() => window.open('https://github.com/fahadali63/pinboard', '_blank', 'noopener')} /><Row icon="shield" title="Privacy" to="privacy" /><Row icon="help" title="Questions" to="faq" /></Card></div></Page>;
}
export function Privacy() {
  return <Page title="Privacy" to={state().started ? 'settings' : 'welcome'}><div className="card big doc selectable" style={{ maxWidth: 720 }}><p>Short version: your board is yours. No ads, no tracking, nothing sold.</p>
    <h2>Without an account</h2><p>Everything stays on this device. Nothing is sent anywhere.</p>
    <h2>With an account</h2><ul><li>Your email, notes, reminders, dates, settings and files are stored so your devices stay the same.</li><li>Notes you lock are encrypted on your device with your notes password before they leave it. Their titles and attached files are not.</li><li>Push alerts pass through your browser maker's service, encrypted.</li></ul>
    <h2>Google Gemini</h2><p>When you are signed in, what you say or type into Capture, the scans and recordings you ask it to read, and the text of your unlocked notes used for smart search are sent to Google Gemini. So is a photo or PDF you share to Pinboard, to say what it is, and notes you ask it to sort. Locked notes are never sent.</p>
    <h2>Money</h2><p>Khata and expenses are only a record. Pinboard never moves money, the other person is not told, and none of it goes to Gemini. A sentence you type is read on your device. When you speak it, your browser or phone turns it into text.</p>
    <h2>Shared lists</h2><p>People in a shared list see the list, everything in it and your name. They see nothing else. A note linked to a reminder is not shared with it.</p>
    <h2>Your Google account</h2><p>Only if you connect it. Pinboard then shows your calendar events, your Google Tasks, and the sender, subject and date of email that is starred or important. It can tick off tasks. It can't open the text of an email or change your calendar. The server keeps your Google sign-in, encrypted, and passes the rest on without storing it. None of it goes to Gemini, to advertisers or to anyone else. Disconnect at any time in Settings, Calendars.</p>
    <h2>Your browser's voice typing</h2><p>In a browser, voice typing uses the browser's own speech service, which may send sound to its maker.</p>
    <h2>Leaving</h2><p>Export everything or delete your account in <Link to="settings/data">Your data</Link>. Deleting removes your data and files from the server.</p></div></Page>;
}
