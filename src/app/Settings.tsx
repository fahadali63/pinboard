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
import { toMarkdown } from '../../shared/markdown';
import { alertReach, alertState, disableAlerts, enableAlerts, type AlertState } from '../lib/notify';
import { desktop, deviceWord, isAndroid, isMac, isNative, SITE, VERSION } from '../lib/platform';
import { go, me, saveProfile, saveSettings, signOut, state, sync, toast, useStore, waitingNames, write, type Me as MeInfo } from '../lib/store';
import { FACES } from '../../shared/avatar';
import { cityOf, clock, fmtSize, plural, relDay, timeOf } from '../lib/format';
import { Banner, Bars, confirm, Empty, Field, Head, Headline, Icon, IB, Link, openMenu, Pane, prompt, Row, Seg, Sheet, Switch, useWide } from './ui';
import { Picture, type IconName } from './art';
import { Me, Pic, PickAvatar, PickLetters, Profile, setAvatar } from './avatar';
import { Bar, SearchButton, TopBar } from './Board';
import { People } from './Inbox';
import { Apps } from './Connected';
import { ensureKey } from './notes/helpers';

export function Settings({ root }: { root?: boolean }) {
  const { path } = useStore((s) => s.route);
  if (root) return <Menu />;
  const page = path[1] ?? '';
  const P = { profile: Profile, avatar: PickAvatar, letters: PickLetters, account: Account, appearance: Appearance, notifications: Notifications, password: Password, calendars: Calendars, data: Data, people: People, apps: Apps }[page];
  return P ? <P /> : <Menu />;
}
export function Page({ title, sub, to = 'settings', children, end }: { title: string; sub?: string; to?: string; children: ReactNode; end?: ReactNode }) {
  return <div className="in"><Bar title={title} to={to} sub={sub} end={end} />{children}</div>;
}
const Card = ({ children }: { children: ReactNode }) => <div className="group">{children}</div>;
const syncedText = (s: ReturnType<typeof state>) => (s.expired ? 'Signed out. Tap to sign in again' : s.syncError ? "Couldn't sync yet" : s.syncing ? 'Backing up…' : s.lastSync ? (Date.now() - s.lastSync < 90e3 ? 'Backed up just now' : `Backed up at ${timeOf(new Date(s.lastSync))}`) : 'Backed up');

const LOOK = { system: 'Follows your device', light: 'Light', dark: 'Dark' };
function Menu() {
  const s = useStore(), wide = useWide();
  const st = s.profile.settings, u = s.session?.user, name = s.profile.display_name || u?.name || (u ? u.email.split('@')[0] : 'You'), calendars = st.calendars?.length ?? 0, people = new Set(s.lists.flatMap((l) => l.shared?.members.map((m) => m.id) ?? []).filter((x) => x !== u?.id)).size;
  const you = <section className="card row gap16" style={{ padding: 18 }}><button className="withcam" aria-label="Change your picture" onClick={() => go('settings/profile')}><Me size={wide ? 112 : 88} /><i><Icon name="camera" size={18} /></i></button><div className="grow"><h2 className="h-m ell">{name}</h2><p className="small muted ell">{u ? u.email : 'Only on this device'}</p><button className="btn line sm" style={{ marginTop: 10 }} onClick={() => go(u ? 'settings/profile' : 'signin')}>{u ? 'Edit profile' : 'Sign in'}</button></div></section>;
  const faces = !st.avatar && <section className="card col gap12 try"><Head title="Try an avatar" end={<button className="more" onClick={() => go('settings/avatar?own')}>Make my own</button>} /><div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>{FACES.slice(1, wide ? 8 : 6).map((f, i) => <button key={i} aria-label={`Use avatar ${i + 2}`} className="bigpic" onClick={() => setAvatar(f)}><Pic a={f} size={54} /></button>)}</div></section>;
  const row = (icon: IconName, paper: string, title: string, sub: string | undefined, to: string) => <Row icon={icon} paper={paper} title={title} sub={sub} to={to} />;
  const one = <div className="group">{row('palette', 'lilac', 'Look', LOOK[st.theme ?? 'system'], 'settings/appearance')}{row('bell', 'yellow', 'Alerts', st.pushReminders === false ? 'Off' : st.quiet?.on ? `On, quiet from ${clock(st.quiet.from)}` : 'On', 'settings/notifications')}{row('lock', 'sand', 'Notes password', st.lockCheck ? 'Set' : 'Not set', 'settings/password')}{row('calendar', 'blue', 'Calendars', calendars ? `${calendars} connected` : 'Google, Apple or Outlook', 'settings/calendars')}{row('plug', 'sand', 'Connected apps', 'Use Pinboard from Claude', 'settings/apps')}{row('cloud', 'green', 'Your data', u ? syncedText(s) : 'Only on this device', 'settings/data')}{row('users', 'lilac', 'People', people ? `${people} on your lists` : 'Share a list with someone', 'settings/people')}{row('cake', 'peach', 'Special days', 'Eid, Mother’s Day and more', 'dates/setup')}</div>;
  const two = <div className="group"><Row icon="key" title="Account" sub={u ? undefined : 'Sign in to back up'} to="settings/account" />{u?.owner && <Row icon="activity" title="Control centre" to="control" />}<Row icon="help" title="Help" to="help" /><Row icon="info" title="About" value={`Version ${VERSION}`} to="about" /></div>;
  if (wide) return <div className="in"><Bar title="Settings" to="board" /><div className="grid2"><div className="col">{you}{faces}</div><div className="col">{one}{two}</div></div></div>;
  return <div className="in"><TopBar title="Settings" sub={u?.email ?? 'On this device'} acts={<><SearchButton /><IB icon="help" label="Help" onClick={() => go('help')} /></>} /><Headline a="Your Pinboard," b="your way." /><Pane>{you}{faces}{one}{two}</Pane></div>;
}

function Account() {
  const s = useStore();
  const wide = useWide();
  const tz = s.profile.timezone;
  const [leaving, setLeaving] = useState(false), wait = s.waiting;
  const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [tz];
  return (
    <Page title="Account">
      <div className={wide ? 'grid2' : 'col gap16'}><Card>{s.session ? <><Row icon="mail" title="Email" sub={s.session.user.email} /><Row icon="rotate" title="Back up now" sub={syncedText(s)} onClick={() => void sync()} /></> : <Row icon="cloud" title="Sign in" sub="Back up this board and open it on other devices" to="signin" />}<Row icon="user" title="Name and picture" to="settings/profile" />{s.session?.user.owner && <Row icon="activity" title="Control centre" to="control" />}</Card>
        <Field label="Time zone" hint={tz !== guessTimezone() ? <>This {deviceWord} is in {cityOf(guessTimezone())}. <button style={{ textDecoration: 'underline', fontWeight: 600 }} onClick={() => saveProfile({ timezone: guessTimezone() })}>Use that</button></> : 'Decides when “9 AM” is.'}>{(id) => <select id={id} className="input" value={tz} onChange={(e) => saveProfile({ timezone: e.target.value })}>{[...new Set([tz, ...zones])].map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>}</Field></div>
      {s.session && <div><button className="btn sm danger-soft" onClick={() => setLeaving(true)}><Icon name="logout" size={18} />Sign out</button></div>}
      {leaving && <Sheet className="small" title="Sign out?" onClose={() => setLeaving(false)}><p className="muted">{wait ? `${plural(wait, 'change')} on this ${deviceWord} never reached your account and will be lost: ${waitingNames().slice(0, 3).join(', ')}.` : `Your board stays safe in your account. It goes from this ${deviceWord}.`}</p><button className="btn danger-soft" onClick={() => { setLeaving(false); void signOut(); }}>Sign out</button><button className="btn" onClick={() => setLeaving(false)}>Stay</button></Sheet>}
    </Page>
  );
}

const PV = { system: ['linear-gradient(105deg, #f6f6f7 50%, #0b0b0d 50%)', '#83838c', '#b4583c', '#b09a55', '#6d6d75'], light: ['#f6f6f7', '#111113', '#ffddd2', '#f7eccb', '#ececee'], dark: ['#0b0b0d', '#fff', '#3a1f16', '#322b17', '#1f1f23'], black: ['#000', '#fff', '#3a1f16', '#322b17', '#17171a'] } as const;
type Theme = keyof typeof PV;
function Appearance() {
  const st = useStore((s) => s.profile.settings), wide = useWide();
  const now: Theme = st.theme === 'dark' ? (st.amoled ? 'black' : 'dark') : st.theme ?? 'system';
  const set = (t: Theme) => saveSettings(t === 'black' ? { theme: 'dark', amoled: true } : t === 'dark' ? { theme: 'dark', amoled: false } : { theme: t });
  const pick = (t: Theme, l: string) => <button key={t} role="radio" aria-checked={now === t} onClick={() => set(t)}><span className="pv" style={{ background: PV[t][0] }}>{PV[t].slice(1).map((c, i) => <i key={i} style={{ background: c }} />)}</span><span>{l}</span></button>;
  return (
    <Page title="Look"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <div className="themes" role="radiogroup" aria-label="Look">{pick('light', 'Light')}{pick('dark', 'Dark')}{pick('black', 'Black')}</div>
      <Card><div className="item"><span className="tx"><b>Follow my {deviceWord === 'computer' ? 'computer' : 'phone'}</b><span>Dark when it's dark there</span></span><Switch label="Follow my device" on={now === 'system'} set={(v) => set(v ? 'system' : document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')} /></div>
        {now === 'system' && <div className="item"><span className="tx"><b>Pure black at night</b><span>Saves battery on OLED screens</span></span><Switch label="Pure black at night" on={!!st.amoled} set={(v) => saveSettings({ amoled: v })} /></div>}
        <div className="item"><span className="tx"><b>Larger text</b><span>Bigger words and buttons in lists and notes</span></span><Switch label="Larger text" on={!!st.big} set={(v) => saveSettings({ big: v })} /></div>
        <div className="item"><span className="tx"><b>Less movement</b><span>Things fade in, nothing slides</span></span><Switch label="Less movement" on={!!st.calm} set={(v) => saveSettings({ calm: v })} /></div></Card></div>
      <div className="col gap16"><Head title="Notes on your board" /><Seg label="Notes on your board" value={st.notesView ?? 'grid'} set={(v) => saveSettings({ notesView: v })} options={[{ v: 'grid', l: 'Cards' }, { v: 'list', l: 'List' }]} />
        {!isNative && <><Head title="Icon in your browser tab" /><div className="appicons" role="radiogroup" aria-label="Icon in your browser tab">{(['ink', 'volt', 'paper'] as const).map((k) => <button key={k} role="radio" aria-checked={(st.appIcon ?? 'ink') === k} aria-label={{ ink: 'Black', volt: 'Orange', paper: 'White' }[k]} onClick={() => saveSettings({ appIcon: k })}><img src={`/icons/tab-${k}.svg`} alt="" /></button>)}</div></>}</div></div></Page>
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
  const time = (v: string, set: (x: string) => void, l: string) => <input type="time" className="input low" aria-label={l} style={{ width: 132, paddingInline: 12 }} value={v} onChange={(e) => e.target.value && set(e.target.value)} />;
  return (
    <Page title="Alerts"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <Card><div className="item"><Icon name="bell" size={22} /><span className="tx"><b>Alerts on this {deviceWord}</b><span>{on === 'on' ? { closed: 'Works with Pinboard closed', tray: 'Works while Pinboard is in the tray', open: 'Works while Pinboard is open in a tab' }[reach] : on === 'denied' ? `Blocked in your ${isAndroid ? 'phone' : 'browser'} settings` : on === 'needs-install' ? 'Add Pinboard to your Home Screen first' : on === 'unsupported' ? "This browser can't show alerts" : 'Off'}</span></span><Switch label={`Alerts on this ${deviceWord}`} on={on === 'on'} disabled={!on || on === 'unsupported' || on === 'needs-install' || on === 'denied'} set={async (v) => { if (v) await enableAlerts(); else await disableAlerts(); look(); }} /></div>
        {login !== null && <div className="item"><Icon name="zap" size={22} /><span className="tx"><b>Open when I log in</b><span>Starts quietly, so alerts never wait for you</span></span><Switch label="Open when I log in" on={login} set={(v) => void desktop!.openAtLogin(v).then(setLogin)} /></div>}</Card>
      {on === 'on' && reach === 'open' && <Banner tone="info">{signedIn ? 'Closed-app alerts are not set up on this Pinboard yet. The Android and desktop apps have them.' : 'To get alerts with the tab closed, sign in or use the Android or desktop app.'}</Banner>}
      <Card><div className="item"><Icon name="clock" size={22} /><span className="tx"><b>Default time</b><span>When you give a day but no time</span></span>{time(st.defaultTime ?? '09:00', (v) => put({ defaultTime: v }), 'Default time')}</div>
        <Row icon="timer" title="Snooze" value={(st.snoozeMinutes ?? 60) >= 60 ? plural((st.snoozeMinutes ?? 60) / 60, 'hour') : `${st.snoozeMinutes} minutes`} onClick={() => openMenu({ x: innerWidth - 40, y: innerHeight / 3 }, [10, 30, 60, 120, 180].map((m) => ({ label: m >= 60 ? plural(m / 60, 'hour') : `${m} minutes`, checked: (st.snoozeMinutes ?? 60) === m, run: () => put({ snoozeMinutes: m }) })))} /></Card></div>
      <div className="col gap16"><Head title="Quiet hours" /><Card><div className="item"><Icon name="moon" size={22} /><span className="tx"><b>Hold alerts back at night</b><span>{q.on ? `They wait until ${clock(q.to)}` : 'They wait until morning'}</span></span><Switch label="Quiet hours" on={q.on} set={(v) => put({ quiet: { ...q, on: v } })} /></div>{q.on && <div className="item"><span className="tx">From</span>{time(q.from, (v) => put({ quiet: { ...q, from: v } }), 'Quiet from')}</div>}{q.on && <div className="item"><span className="tx">Until</span>{time(q.to, (v) => put({ quiet: { ...q, to: v } }), 'Quiet until')}</div>}</Card>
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
  return <Page title="Notes password"><div className="col gap16" style={{ maxWidth: 480, width: '100%', margin: '0 auto' }}><div className="empty"><Picture icon="lock" size={150} /><h2 className="h-m">{check ? 'Your notes password is set' : 'Lock what is private'}</h2><p>{check ? `${plural(locked, 'note')} locked with it.` : 'One password for all your locked notes. Make it once, then lock any note from its menu.'}</p></div>
    <Banner tone="warn" icon="triangle-alert">Nobody can reset this, not even us. If you forget it, locked notes stay locked for good.</Banner>{check ? <Card><Row icon="key" title="Change password" onClick={() => void change()} />{finger.ready && <Row icon="fingerprint" title="Fingerprint or face" sub="Opens locked notes on this phone" end={<Switch label="Fingerprint or face" on={finger.saved} set={(v) => void setTouch(v)} />} />}{open && <Row icon="lock" title="Lock all now" sub="Asks for the password again" onClick={() => { forgetKey(); setOpen(false); toast('Locked', undefined, 'check'); }} />}</Card> : <button className="btn ink" onClick={async () => { if (await ensureKey()) { setOpen(true); toast('Password set', undefined, 'check'); } }}>Make a password</button>}</div></Page>;
}

function GoogleCard() {
  const g = useGoogle();
  const [busy, setBusy] = useState(false);
  if (!g?.ready && !g?.connected) return null;
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  const names = { calendar: 'Calendar', tasks: 'Tasks', mail: 'Gmail' };
  const off = async () => { if (await confirm({ title: 'Disconnect Google?', text: 'Your calendar, tasks and email leave Pinboard. Nothing changes in Google.', ok: 'Disconnect' })) await run(async () => { await disconnectGoogle(); toast('Google is disconnected.', undefined, 'check'); }); };
  return <div className="card big col gap12"><div className="row"><Icon name="link" size={22} /><b className="h-s">Google on your Dashboard</b></div>
    {g.connected ? <><p className="small">Connected{g.email ? ` as ${g.email}` : ''}: {g.parts.map((p) => names[p]).join(', ')}.</p><div className="two"><button className="btn line" disabled={busy} onClick={() => void run(connectGoogle)}>Change</button><button className="btn line" disabled={busy} onClick={() => void off()}>Disconnect</button></div></>
      : <button className="btn ink" disabled={busy} onClick={() => void run(connectGoogle)}>{g.ended ? 'Connect again' : 'Connect Google'}</button>}
    <p className="hint">Pinboard reads your events, and who sent an email, its subject and its date. It can't open the text of an email. It can tick off Google Tasks. None of it is stored or sent to Gemini.</p></div>;
}

function Calendars() {
  const st = useStore((s) => s.profile.settings);
  const session = useStore((s) => s.session);
  const wide = useWide();
  const cals = st.calendars ?? [], feed = st.calendarFeed;
  const [url, setUrl] = useState(''), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  if (!session) return <Page title="Calendars"><Empty icon="calendar" title="Calendars need an account"><p>The link between Pinboard and your calendar runs on our side, so it needs to know which board is yours.</p><button className="btn ink" onClick={() => go('signin')}>Sign in</button><p className="small">You can still add any single date to your calendar from its page.</p></Empty></Page>;
  const turn = async (on: boolean) => { setBusy(true); try { saveSettings({ calendarFeed: await setFeed(on) }); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const n = await testCalendar(url.trim()); saveSettings({ calendars: [...cals, { id: crypto.randomUUID(), name: name.trim() || 'Calendar', url: url.trim(), color: ['blue', 'lilac', 'peach', 'green'][cals.length % 4] }] }); setUrl(''); setName(''); refreshCalendars(true); toast(`Connected. ${plural(n, 'event')} in the next month.`, undefined, 'check'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <Page title="Calendars" sub="See Pinboard in your calendar, and your calendar in Pinboard."><div className={wide ? 'grid2' : 'col gap16'}>
      <GoogleCard />
      <div className="card big col gap12"><div className="row"><Icon name="share" size={22} /><span className="grow"><b className="h-s">Pinboard in your calendar</b></span><Switch label="Share to my calendar" on={!!feed} disabled={busy} set={turn} /></div><p className="muted small">Your reminders and dates show up in Google, Apple or Outlook, and stay up to date.</p>
        {feed && <><div className="two"><a className="btn ink" href={googleAddUrl(feed)} target="_blank" rel="noopener noreferrer">Add to Google</a><a className="btn" href={webcalUrl(feed)}>Apple or Outlook</a></div><button className="btn line" onClick={() => { void navigator.clipboard.writeText(feedUrl(feed)); toast('Link copied.', undefined, 'check'); }}><Icon name="copy" size={17} />Copy the private link</button><p className="hint">Anyone with this link can read your reminders. Turning it off stops the link for good. Google can take a few hours to refresh.</p></>}</div>
      <div className="card big col gap12"><div className="row"><Icon name="calendar" size={22} /><b className="h-s">Your calendars in Schedule</b></div>
        {!!cals.length && <div className="rows">{cals.map((c) => <div key={c.id} className="item"><i className="dotc" style={{ color: `var(--list-${c.color ?? 'blue'})` }} /><span className="tx"><b>{c.name}</b></span><IB icon="trash" label={`Remove ${c.name}`} tone="bare" size="sm" onClick={() => { saveSettings({ calendars: cals.filter((x) => x.id !== c.id) }); }} /></div>)}</div>}
        <form className="col gap12" onSubmit={add}><Field label="Private calendar address" bad={err}>{(id) => <input id={id} className="input" placeholder="https://… .ics" value={url} onChange={(e) => { setUrl(e.target.value); setErr(''); }} />}</Field><Field label="Name">{(id) => <input id={id} className="input" placeholder="Work" value={name} onChange={(e) => setName(e.target.value)} />}</Field><button className="btn ink" disabled={busy || !url.trim()}>{busy ? 'Checking…' : 'Connect'}</button></form>
        <details><summary className="small muted" style={{ cursor: 'pointer' }}>Where do I find the address?</summary><ul className="small muted" style={{ marginTop: 8, display: 'grid', gap: 6 }}><li><b>Google:</b> on a computer, Settings, your calendar, “Secret address in iCal format”.</li><li><b>Apple:</b> Calendar, share the calendar, Public Calendar, copy the link.</li><li><b>Outlook:</b> on the web, Settings, Shared calendars, Publish, copy the ICS link.</li></ul></details></div></div></Page>
  );
}

function Data() {
  const s = useStore();
  const wide = useWide();
  const [info, setInfo] = useState<MeInfo | null>(null);
  const [local, setLocal] = useState<Record<string, number>>({});
  useEffect(() => { if (s.session && !s.expired) void me().then(setInfo); void localFiles().then((f) => { const o: Record<string, number> = {}; for (const x of f) o[x.kind] = (o[x.kind] ?? 0) + x.size; setLocal(o); }); }, []);
  const used = info ? info.storage.used as Record<string, number> : local;
  const total = Object.values(used).reduce((a, b) => a + b, 0), limit = info?.storage.limit;
  const [busy, setBusy] = useState<'export' | 'restore' | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const kinds = [['scan', 'Scans', 'var(--pin)'], ['image', 'Photos', 'var(--list-amber)'], ['audio', 'Recordings', 'var(--list-lilac)'], ['file', 'Files', 'var(--list-blue)']] as const;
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
      const v = await prompt({ title: 'Delete your account?', text: 'Every note, reminder, date and file goes, from our side and from this device. Nobody can bring it back. Export everything first if you want a copy. Type DELETE to go on.', placeholder: 'DELETE', ok: 'Delete' });
      if (v?.toUpperCase() !== 'DELETE') return;
      try { await api('/api/me', undefined, 'DELETE'); await signOut(); toast('Your account is deleted.'); } catch (e) { toast((e as Error).message); }
    } else if (await confirm({ title: 'Erase this board?', text: 'Every note, reminder and date on this device is deleted. There is no backup.', ok: 'Erase', danger: true })) await signOut();
  }
  return (
    <Page title="Your data"><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">
      <div className="card big"><div className="sect"><b className="h-s">Files</b><span className="small muted">{fmtSize(total)}{limit ? ` of ${fmtSize(limit)}` : ` on this ${deviceWord}`}</span></div><div style={{ display: 'flex', gap: 3, height: 12, marginTop: 14, borderRadius: 9, overflow: 'hidden', background: 'var(--line)' }}>{kinds.map(([k, , c]) => used[k] ? <i key={k} style={{ width: `${Math.max(1.5, (used[k] / (limit ?? total)) * 100)}%`, background: c }} /> : null)}</div><div className="row gap16 wrap small" style={{ marginTop: 14 }}>{kinds.map(([k, l, c]) => <span key={k} className="row gap8"><i className="dotc" style={{ color: c }} />{l}<span className="muted">{used[k] ? fmtSize(used[k]) : '0'}</span></span>)}</div></div>
      {s.session && <div className={`banner ${s.syncError || s.expired ? 'bad' : 'good'}`}><Icon name="cloud" size={24} /><span className="grow">{syncedText(s)}</span><button className="btn white sm" onClick={() => void sync()}>Now</button></div>}<Card>{!s.session && <Row icon="cloud" title="No backup yet" sub="Sign in to turn it on" to="signin" />}{!!s.waiting && <Row icon="rotate" title={`${plural(s.waiting, 'change')} waiting`} sub={waitingNames().slice(0, 2).join(', ')} onClick={() => void sync()} />}</Card></div>
      <div className="col gap16"><Card><Row icon="download" title="Export everything" sub={busy === 'export' ? 'Packing your board…' : 'One file with your notes, photos, scans, reminders and dates'} onClick={() => !busy && void exportAll('json')} /><Row icon="history" title="Restore from a backup" sub={busy === 'restore' ? 'Opening it…' : 'Choose a file made with Export everything'} onClick={() => !busy && picker.current?.click()} /><Row icon="doc" title="Export notes" sub="Readable in any text editor (Markdown)" onClick={() => void exportAll('md')} /></Card><input ref={picker} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
        <Card><Row icon="trash" bad title={s.session ? 'Delete account' : 'Erase this board'} sub="Cannot be undone" onClick={() => void erase()} /></Card></div></div></Page>
  );
}

// ── Control center (owner only) ──

type Ctl = { health: { name: string; ok: boolean; detail: string }[]; limit: number; usage: Record<string, number>; deliveries: { title: string; ok: boolean; at: string }[] };
export function Control() {
  const [d, setD] = useState<Ctl | null>(null), [err, setErr] = useState(''), wide = useWide();
  const load = () => { setErr(''); api<Ctl>('/api/control').then(setD).catch((e: ApiError) => setErr(e.message)); };
  useEffect(load, []);
  const kinds: Record<string, string> = { assist: 'Capture', vision: 'Reading scans and voice', search: 'Smart search', ask: 'Ask Pinboard' };
  const [mailing, setMailing] = useState(false);
  const test = async () => { setMailing(true); try { const r = await api<{ to: string }>('/api/control', { test: 'mail' }); toast(`Sent to ${r.to}. Look in spam too.`, undefined, 'check'); } catch (e) { setErr((e as Error).message); } finally { setMailing(false); } };
  return <Page title="Control centre" sub="Only you, the owner, can see this." end={<IB icon="rotate" label="Check again" onClick={load} />}>
    {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}{!d && !err && <div className="card row"><span className="spin" />Checking every service…</div>}
    {d && <div className={wide ? 'grid2' : 'col gap16'}><Card>{d.health.map((h) => <div key={h.name} className="item"><span className={`tile ${h.ok ? 'good' : 'bad'}`}><Icon name={h.ok ? 'check' : 'triangle-alert'} size={21} /></span><span className="tx"><b>{h.name}</b><span>{h.detail}</span></span>{h.name === 'Email sign-in' && h.ok && <button className="chip sm quiet" disabled={mailing} onClick={() => void test()}>{mailing ? 'Sending' : 'Send a test'}</button>}</div>)}</Card>
      <div className="col gap16"><div className="card big"><b className="h-s">AI use today</b>{Object.entries(kinds).map(([k, l]) => <div key={k} style={{ marginTop: 12 }}><div className="sect small"><span>{l}</span><span className="muted">{d.usage[k] ?? 0} of {d.limit}</span></div><div style={{ marginTop: 8 }}><Bars solid done={d.usage[k] ?? 0} of={d.limit} /></div></div>)}</div>
        <Card>{d.deliveries.map((x, i) => <Row key={i} icon={x.ok ? 'bell' : 'triangle-alert'} bad={!x.ok} title={x.title} sub={`${relDay(new Date(x.at))}, ${timeOf(new Date(x.at))}`} value={x.ok ? 'Sent' : 'Failed'} />)}{!d.deliveries.length && <p className="muted small" style={{ padding: '14px 0' }}>No alerts sent yet.</p>}</Card></div></div>}
  </Page>;
}

// ── Help, About, FAQ, Privacy ──

const FAQ: [string, string][] = [
  ['Do I need an account?', 'No. Notes, reminders, dates, scans, drawings and typing into Capture all work without one, on this device. An account adds backup, your other devices, and smarter Capture and search.'],
  ['Does it work offline?', 'Yes. Everything opens and saves on your device first. Changes go to your account when you are connected again.'],
  ['Why did an alert not arrive?', 'Check Settings, Alerts. In a browser without an account, alerts need the tab open. The Android app rings with the app closed. The desktop app rings while it sits in the tray.'],
  ['What can I say to Capture?', '“Remind me to call mum at 6 tomorrow”, “Add milk to Groceries”, “Water plants every Sunday at 8”, “Ayesha\'s birthday is 4 January”, “What is due this week?”. You see what it understood before it saves.'],
  ['How does Pinboard know what a note is about?', 'It reads the words and links in it, on your device, and puts it under a heading such as Recipes, Money or Places and trips. A photo of a bill and a typed bill end up together. If it is wrong, hold the note, choose “What is this about?” and pick another.'],
  ['How do I save things from other apps?', 'In the Android app, tap Share in any app and choose Pinboard. You see what it is and where it goes before it is saved. On a computer, drop a file on Pinboard or paste.'],
  ['How do I change my picture?', 'Settings, then tap your picture. Take a photo, choose one, pick an avatar or make your own, or use your letters. People you share a list with see it. Nobody else does.'],
  ['How do I share a list?', 'Reminders, Lists, open the list and tap the share icon. Send the invitation link. Whoever joins can add, tick off and delete in that list, and sees nothing else of yours. Both of you need an account.'],
  ['How do I ask about my own things?', 'Open Ask Pinboard from All places, Search or the side of the screen. “When did I last pay the gas bill?”, “Who owes me money?”. If it would save something, you see it first. Without an account it looks through what is on this device.'],
  ['Can I use Pinboard from Claude?', 'Yes. Settings, Connected apps has an address to add to Claude as a custom connector. You sign in, and choose whether Claude may change things and whether Money is included. It can’t delete anything for good, and never sees what is in locked notes. Disconnect it any time on the same page.'],
  ['How do comments work?', 'Open a reminder in a shared list and tap Comments. Everyone in that list can read and answer. What others say or tick off shows up in your Inbox.'],
  ['How do goals move?', 'Link a reminder to a goal and tick it off, or open the goal and add to it by hand. Deleting a finished reminder does not take anything away.'],
  ['What is Khata?', 'A small book of who owes whom. Add a name, then tap “I gave” for money that should come back to you, or “I got” for money you should pay back. Pinboard keeps the balance and names each entry: lent, got back, borrowed or paid back. It is private to you and never counts as spending.'],
  ['How do sums in notes work?', 'Type 12 x 450 = and the answer appears. Tap it, or the space next to it, to keep it in the note. Tab does the same. Words in front are fine: Bilal: 470 + 620 - 500 =. You can name values too: rent = 900, then rent x 12 =.'],
  ['I forgot my notes password', 'It is never sent to us, so it cannot be reset. If the note is open on another device where you already unlocked it, remove the lock there. Otherwise the locked text cannot be recovered.'],
  ['Who can read my notes?', 'You. Synced notes are stored in the database of the Pinboard you signed in to, so its owner runs that server. Locked notes are encrypted on your device first and cannot be read there. Smart Capture, scan reading and smart search send that text to Google Gemini.'],
  ['How do I keep a backup?', 'Settings, Your data, Export everything. The file holds your notes, photos, scans, reminders and dates. Restore from a backup, on the same page, brings it back and never deletes anything.'],
  ['How do I get deleted notes back?', 'Board, All places, Recently deleted. Notes stay there for 30 days.'],
];
export function Help({ only }: { only?: boolean }) {
  const [q, setQ] = useState('');
  const wide = useWide();
  const list = FAQ.filter(([a, b]) => `${a} ${b}`.toLowerCase().includes(q.toLowerCase()));
  const mod = isMac ? '⌘' : 'Ctrl';
  return <Page title={only ? 'Questions' : 'Help'} to={state().started ? 'settings' : 'welcome'}><div className="field" style={{ maxWidth: 560 }}><label htmlFor="helpq">What's the matter?</label><div className="addbar"><span style={{ paddingLeft: 12 }}><Icon name="search" /></span><input id="helpq" placeholder="Try “shared list”" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
    <div className={wide && !only ? 'grid2' : 'col gap16'}><div className="col gap8">{!!list.length && <div className="group">{list.map(([a, b]) => <details key={a} className="faq" name="faq"><summary>{a}<Icon name="chevron-down" size={18} /></summary><p>{b}</p></details>)}</div>}{!list.length && <p className="muted" style={{ padding: 8 }}>Nothing about that. Ask us below.</p>}</div>
      {!only && <div className="col gap16">{(deviceWord === 'computer') && <div className="card big"><b className="h-s">Shortcuts</b><div className="rows" style={{ marginTop: 6 }}>{[[`${mod} K`, 'Search or jump anywhere'], [`${mod} J`, 'Capture'], [`${isMac ? '⌥' : 'Alt'} N`, 'New note'], ['Tab', 'Accept a sum in a note'], ['Esc', 'Close what is open']].map(([k, l]) => <div key={l} className="item" style={{ minHeight: 44 }}><span className="tx">{l}</span><span className="kbd">{k}</span></div>)}</div></div>}
        <Card><Row icon="mail" title="Tell us a problem" sub="On GitHub" onClick={() => window.open('https://github.com/fahadali63/pinboard/issues', '_blank', 'noopener')} /><Row icon="shield" title="Privacy" to="privacy" /></Card></div>}</div></Page>;
}
export function About() {
  return <Page title="About" to={state().started ? 'settings' : 'welcome'}><div className="empty"><img src="/icons/app-icon-192.png" alt="" width={96} height={96} /><h2 className="h-l">Pinboard</h2><p>Version {VERSION}. Free, with no ads and no tracking.</p></div>
    <div style={{ maxWidth: 480, width: '100%', margin: '0 auto' }}><Card>{!isNative && <Row icon="download" title="Get the apps" sub="Android, Windows, Mac and Linux" onClick={() => window.open('https://github.com/fahadali63/pinboard/releases/latest', '_blank', 'noopener')} />}<Row icon="globe" title="Website" onClick={() => window.open(`${SITE}/?site`, '_blank', 'noopener')} /><Row icon="star" title="Source code" sub="Public on GitHub" onClick={() => window.open('https://github.com/fahadali63/pinboard', '_blank', 'noopener')} /><Row icon="shield" title="Privacy" to="privacy" /><Row icon="help" title="Questions" to="faq" /></Card></div></Page>;
}
export function Privacy() {
  return <Page title="Privacy" to={state().started ? 'settings' : 'welcome'}><div className="card big doc selectable" style={{ maxWidth: 720 }}><p>Short version: your board is yours. No ads, no tracking, nothing sold.</p>
    <h2>Your picture</h2><p>A photo you choose is made small on your device first, then kept with your profile. Only people who share a list with you see it.</p><h2>Without an account</h2><p>Everything stays on this device. Nothing is sent anywhere.</p>
    <h2>With an account</h2><ul><li>Your email, notes, reminders, dates, settings and files are stored so your devices stay the same.</li><li>Notes you lock are encrypted on your device with your notes password before they leave it. Their titles and attached files are not.</li><li>Push alerts pass through your browser maker's service, encrypted.</li></ul>
    <h2>Google Gemini</h2><p>When you are signed in, what you say or type into Capture, the scans and recordings you ask it to read, and the text of your unlocked notes used for smart search are sent to Google Gemini. So is a photo or PDF you share to Pinboard, to say what it is, and notes you ask it to sort. When you ask Pinboard something, your question goes there with the unlocked notes, reminders and dates that may hold the answer. Locked notes are never sent. The questions and answers are kept only on your device.</p>
    <h2>Claude and other apps you connect</h2><p>Only if you connect one. It can then read your notes, reminders, dates, habits, goals and time, and Money if you leave that on. If you leave changing on, it can also add and edit them, but not delete for good. Changes in a shared list are seen by everyone in it. It gets the titles of locked notes but never what is in them. That includes comments and names in lists you share. What it reads goes to the maker of that app: for Claude, that is Anthropic. Disconnect at any time in Settings, Connected apps.</p>
    <h2>Money</h2><p>Khata and expenses are only a record. Pinboard never moves money, the other person is not told, and none of it goes to Gemini. Questions about money in Ask Pinboard are answered on your device. A sentence you type is read on your device. When you speak it, your browser or phone turns it into text.</p>
    <h2>Shared lists</h2><p>People in a shared list see the list, everything in it, and your name and picture. They see nothing else. A note or a goal linked to a reminder is not shared with it. Comments are seen by everyone in that list. If you invite someone by email address, the address is kept until they join or you take it back.</p>
    <h2>Your Google account</h2><p>Only if you connect it. Pinboard then shows your calendar events, your Google Tasks, and the sender, subject and date of email that is starred or important. It can tick off tasks. It can't open the text of an email or change your calendar. The server keeps your Google sign-in, encrypted, and passes the rest on without storing it. None of it goes to Gemini, to advertisers or to anyone else. Disconnect at any time in Settings, Calendars.</p>
    <h2>Your browser's voice typing</h2><p>In a browser, voice typing uses the browser's own speech service, which may send sound to its maker.</p>
    <h2>Leaving</h2><p>Export everything or delete your account in <Link to="settings/data">Your data</Link>. Deleting removes your data and files from the server.</p></div></Page>;
}
