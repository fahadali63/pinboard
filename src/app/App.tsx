import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { todayYmd, go, openCapture, openSearch, newNote, setState, state, sync, useStore, waitingNames, back, sorted, continueWithoutAccount, toast, liveNotes } from '../lib/store';
import { VERSION, isAndroid, isMac, deviceWord } from '../lib/platform';
import { listColor, plural } from '../lib/format';
import { startAlerts } from '../lib/notify';
import { Empty, Hosts, Icon, IB, Link, Row, useWide, confirm } from './ui';
import { Logo, Mark, Picture, type IconName } from './art';
import { Me } from './avatar';
import { Bell, Missed } from './Missed';
import { addFolder, Board } from './Board';
import { newList, NewList, Reminders } from './Reminders';
import { Dates } from './Dates';
import { Money } from './Money';
import { Pager, TABS } from './Pager';
import { AskKind } from './Kinds';
import { ShareIn } from './ShareIn';
import { Join } from './Together';
import { Connect } from './Connected';
import { Inbox } from './Inbox';
import { Ask } from './Ask';
import { GoalPage, Goals } from './Goals';
import { Time } from './Time';
import { Progress } from './Progress';
import { useNews } from '../lib/inbox';
import { listenIncoming, takeShared } from '../lib/incoming';
import { startNative } from '../lib/native';
import { Dashboard, GoogleBack } from './Dashboard';
import { Capture, Search } from './Capture';
import { About, Control, Help, Privacy, Settings } from './Settings';
import { Approve, LinkSignIn, SignIn, StartWithout, Tour, TurnOn, Welcome } from './Gate';
import { useDays, useToday } from './data';
import { useHabits } from './Habits';
import { plannedOn } from '../../shared/habits';

const NotePage = lazy(() => import('./notes/NotePage').then((m) => ({ default: m.NotePage })));
const GATE = ['welcome', 'tour', 'start', 'signin', 'notifications'];
const OPEN = [...GATE, 'join', 'connect', 'help', 'faq', 'about', 'privacy', 'setup'];

function useTheme() {
  const theme = useStore((s) => s.profile.settings.theme);
  const amoled = useStore((s) => s.profile.settings.amoled);
  const icon = useStore((s) => s.profile.settings.appIcon ?? 'ink');
  const calm = useStore((s) => !!s.profile.settings.calm);
  const big = useStore((s) => !!s.profile.settings.big);
  useEffect(() => { if (big) document.documentElement.dataset.big = 'on'; else delete document.documentElement.dataset.big; }, [big]);
  const ready = useStore((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const put = () => {
      const pref = theme ?? 'system', dark = pref === 'dark' || (pref === 'system' && mq.matches), el = document.documentElement;
      el.dataset.theme = dark ? 'dark' : 'light';
      if (amoled) el.dataset.amoled = 'on'; else delete el.dataset.amoled;
      if (calm) el.dataset.calm = 'on'; else delete el.dataset.calm;
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? (amoled ? '#000000' : '#0b0b0d') : '#f6f6f7');
      window.pinboardDesktop?.setTheme(pref);
      if (isAndroid) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
      // Read by theme.js before the first paint next time.
      try { localStorage.setItem('pinboard.theme', JSON.stringify({ theme: pref, amoled: !!amoled, calm })); } catch { /* ignore */ }
    };
    put();
    mq.addEventListener('change', put);
    return () => mq.removeEventListener('change', put);
  }, [theme, amoled, calm, ready]);
  useEffect(() => { if (ready) document.querySelector('link[rel=icon]')?.setAttribute('href', `/icons/tab-${icon}.svg`); }, [icon, ready]);
}

export function App() {
  useTheme();
  const { ready, started, route, capture, search, firstSync, expired, incoming } = useStore();
  const [splash, setSplash] = useState(true);
  useEffect(() => { if (ready) { const t = setTimeout(() => setSplash(false), 420); void startAlerts(); if (isAndroid) void import('@capacitor/splash-screen').then((m) => m.SplashScreen.hide()); return () => clearTimeout(t); } }, [ready]);
  useEffect(() => { if (ready) { startNative(); listenIncoming(); } }, [ready]);
  useKeys();
  useAndroidBack();
  const page = route.path[0] ?? '';
  useEffect(() => {
    if (!ready) return;
    if (page.startsWith('signin=') || page.startsWith('link=')) return;
    if (page === 'shared') { go('board', { replace: true }); void takeShared().catch(() => toast("Couldn't open what was shared. Try again.")); return; }
    if (page === 'new') { go('board', { replace: true }); if (route.path[1] === 'note') newNote(); else if (route.path[1] === 'reminder') openCapture({ text: '' }); else openCapture(); return; }
    if (!started && !OPEN.includes(page)) go('welcome', { replace: true });
    else if (started && (!page || page === 'welcome' || page === 'tour' || page === 'start')) go('board', { replace: true });
  }, [ready, started, page]);

  let view: ReactNode = null;
  if (ready) {
    if (page.startsWith('signin=')) view = <LinkSignIn token={page.slice(7)} />;
    else if (page.startsWith('link=')) view = <Approve hash={page.slice(5)} />;
    else if (page === 'join') view = <Join token={route.path[1] ?? ''} />;
    else if (page === 'connect') view = <Connect />;
    else if (page === 'signin') view = <SignIn />;
    else if (page === 'notifications') view = <TurnOn />;
    else if (page === 'sync') view = <NotSynced />;
    else if (page === 'offline') view = <Offline />;
    else if (page === 'setup') view = <SetUp />;
    else if (!started) view = page === 'tour' ? <Tour /> : page === 'start' ? <StartWithout /> : page === 'help' || page === 'faq' || page === 'about' || page === 'privacy' ? <div className="page bare"><Main page={page} /></div> : <Welcome />;
    else view = <Shell page={page} />;
  }
  return <>
    <div className="app">{view}</div>
    {ready && started && capture !== false && <Capture seed={capture} />}
    {ready && started && search && <Search />}
    {ready && started && incoming && <ShareIn x={incoming} />}
    {ready && started && <Drop />}
    {expired && started && page !== 'signin' && !page.startsWith('signin=') && <SignedOut />}
    {ready && started && <><Missed /><AskKind /><NewList /></>}
    <Hosts />
    {splash && <div className={`splash ${ready ? 'bye' : ''}`}><Mark size={104} on="dark" /><b>pinboard</b>{firstSync && <div className="wait"><span className="spin" />Getting your board</div>}</div>}
  </>;
}

function Main({ page }: { page: string }) {
  const id = useStore((s) => s.route.path[1]);
  switch (page) {
    case 'note': return null;
    case 'reminders': return <Reminders />;
    case 'google': return <GoogleBack />;
    case 'dashboard': return <Dashboard />;
    case 'dates': return <Dates />;
    case 'money': return <Money />;
    case 'inbox': return <Inbox />;
    case 'ask': return <Ask />;
    case 'goals': return id ? <GoalPage id={id} /> : <Goals />;
    case 'time': return <Time before={id === 'before'} />;
    case 'progress': return <Progress />;
    case 'settings': return <Settings />;
    case 'control': return <Control />;
    case 'help': return <Help />;
    case 'faq': return <Help only />;
    case 'about': return <About />;
    case 'privacy': return <Privacy />;
    case 'board': case '': return <Board key={id} />;
    default: return <div className="in"><Empty big icon="search" title="That page isn't here"><p>The link may be old.</p><button className="btn ink" onClick={() => go('board')}>Back to Board</button></Empty></div>;
  }
}

const SECTIONS = ['board', 'dashboard', 'reminders', 'dates', 'money', 'inbox', 'ask'];
/** Pages that belong to a section without being in its address. */
const UNDER: Record<string, string> = { note: 'board', goals: 'dashboard', time: 'dashboard', progress: 'dashboard' };
function Shell({ page }: { page: string }) {
  const wide = useWide();
  const path = useStore((s) => s.route.path);
  const section = UNDER[page] ? UNDER[page] : SECTIONS.includes(page) ? page : 'settings';
  const key = path.slice(0, 3).join('/');
  const tab = TABS.indexOf(path.join('/') || 'board');
  const last = useRef(Math.max(0, tab));
  if (tab >= 0) last.current = tab;
  const inner = page === 'note' ? <Suspense fallback={<div className="ed" style={{ background: 'var(--surface)' }} />}><NotePage id={path[1]} /></Suspense> : null;
  if (wide) return <div className="shell"><Side section={section} /><main className="main"><Top />{inner ?? <div className="scroll" key={key} tabIndex={-1}><Notice /><Main page={page} /></div>}</main></div>;
  const bar = tab >= 0 || page === 'board';
  return <main className="phone">
    <Pager at={last.current} on={tab >= 0} bar={bar} section={section} render={(t) => <><Notice />{screen(t)}</>} />
    {tab < 0 && <div className="over-pager">{inner ?? <div className={`page push ${bar ? '' : 'bare'}`} key={key}><Main page={page} /></div>}</div>}
  </main>;
}
/** A main screen, whatever the address says: the phone draws its neighbours too. */
function screen(tab: string) {
  switch (tab) {
    case 'board': return <Board root />;
    case 'dashboard': return <Dashboard />;
    case 'dates': return <Dates root />;
    case 'money': case 'money/khata': return <Money tab={tab} />;
    case 'settings': return <Settings root />;
    default: return <Reminders tab={tab.split('/')[1] ?? 'today'} />;
  }
}

/** One line at the top when something needs saying: offline, not synced, a new version. */
function Notice() {
  const { online, session, syncError, waiting, update, expired } = useStore();
  const pill = (icon: 'wifi-off' | 'circle-alert' | 'gift', text: string, run: () => void, end: string) => <button className="notice" onClick={run}><Icon name={icon} /><span className="grow">{text}</span><span style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>{end}</span></button>;
  if (update) return pill('gift', 'A new Pinboard is ready.', update, 'Update');
  if (!session || expired) return null;
  if (!online) return pill('wifi-off', "You're offline. Everything is saved here.", () => go('offline'), 'Details');
  if (syncError && waiting > 0) return pill('circle-alert', "Couldn't sync the last changes.", () => go('sync'), 'Look');
  return null;
}

function Side({ section }: { section: string }) {
  const s = useStore();
  const here = s.route.path.join('/'), sub = s.route.path[1];
  const t = useToday();
  const soon = useDays().filter((d) => d.days <= 30 && d.item.kind === 'mine').length;
  const { unread } = useNews();
  const today = todayYmd(), habits = useHabits().filter((h) => plannedOn(h.repeat, today) && !h.log?.includes(today)).length;
  const live = liveNotes(s.notes);
  const tags = [...new Set(live.flatMap((n) => n.labels))].slice(0, 6);
  const name = s.profile.display_name || s.session?.user.name;
  // Schedule and Habits live in Reminders, and have their own place here.
  const at = section === 'reminders' && sub === 'schedule' ? 'schedule' : section === 'reminders' && sub?.startsWith('habit') ? 'habits' : section;
  const main: [string, string, string, IconName, number][] = [['board', 'board', 'Board', 'board', live.length], ['dashboard', 'dashboard', 'Dashboard', 'today', 0], ['reminders', 'reminders', 'Reminders', 'list', t.dueToday], ['schedule', 'reminders/schedule', 'Schedule', 'calendar', 0], ['dates', 'dates', 'Dates', 'cake', soon], ['habits', 'reminders/habits', 'Habits', 'target', habits], ['money', 'money', 'Money', 'wallet', 0], ['inbox', 'inbox', 'Inbox', 'inbox', unread], ['ask', 'ask', 'Ask Pinboard', 'chat', 0]];
  const less = (to: string, l: string, lead: ReactNode, n = 0) => <Link key={to} to={to} className="less" aria-current={decodeURIComponent(here) === decodeURIComponent(to) ? 'true' : undefined}>{lead}<span className="ell">{l}</span>{n > 0 && <span className="n">{n}</span>}</Link>;
  return (
    <nav className="side" aria-label="Main">
      <Logo size={30} />
      <button className="btn pin" onClick={() => openCapture()}><Icon name="plus" />Add anything</button>
      {main.map(([k, to, l, i, n]) => <Link key={k} to={to} aria-current={at === k ? 'page' : undefined}><Icon name={i} />{l}{n > 0 && <span className="n">{n}</span>}</Link>)}
      {section === 'board' ? <>
        <div className="over">Folders<button aria-label="New folder" title="New folder" onClick={addFolder}><Icon name="plus" size={16} /></button></div>
        {sorted(s.folders).map((f) => less(`board/folder/${f.id}`, f.name, <Icon name="folder" size={17} />, live.filter((n) => n.folder_id === f.id).length))}
        {!!tags.length && <><div className="over">Tags</div>{tags.map((l) => less(`board/tag/${encodeURIComponent(l)}`, l, <Icon name="tag" size={17} />))}</>}
        <div className="over">Put away</div>{less('board/archive', 'Archive', <Icon name="archive" size={17} />)}{less('board/trash', 'Recently deleted', <Icon name="trash" size={17} />)}</>
        : <><div className="over">Lists<button aria-label="New list" title="New list" onClick={newList}><Icon name="plus" size={16} /></button></div>{sorted(s.lists).map((l) => less(`reminders/list/${l.id}`, l.name, <i className="dotc" style={{ color: listColor(l.color) }} />, t.open.filter((r) => r.list_id === l.id).length))}</>}
      <span style={{ flex: 1, minHeight: 14 }} />
      <Link to={s.session ? 'settings' : 'signin'} className="me"><Me size={36} /><span className="tx"><b className="ell">{s.session ? name || s.session.user.email : name || 'On this device'}</b><span>{s.session ? (s.expired ? 'Signed out' : s.syncError ? 'Waiting to back up' : s.syncing ? 'Backing up…' : 'Backed up') : 'Sign in to back up'}</span></span></Link>
    </nav>
  );
}
function Top() {
  return <header className="top"><button className="find" onClick={openSearch}><Icon name="search" /><span className="grow ell">Search or jump anywhere</span><span className="kbd">{isMac ? '⌘' : 'Ctrl'} K</span></button><span className="grow" /><Bell /><IB icon="help" label="Help" onClick={() => go('help')} /><Link to="settings" aria-label="Settings" title="Settings"><Me /></Link></header>;
}

// ── Whole-page states ──

const State = ({ children, x = true }: { children: ReactNode; x?: boolean }) => <div className="state"><div className="in">{x && <div className="x" style={{ alignSelf: 'flex-start' }}><IB icon="chevron-left" label="Back" onClick={() => back()} /></div>}{children}</div></div>;
function Offline() {
  const { online, waiting } = useStore();
  useEffect(() => { if (online) back(); }, [online]);
  return <State><Picture icon="wifi-off" /><h1 className="h-m">You're offline</h1><p className="muted">Keep going. Everything you add is saved on this {deviceWord} and goes to your account when you're back.</p>{waiting > 0 && <div className="card row" style={{ width: '100%', textAlign: 'left' }}><Icon name="cloud" /><span className="grow">{plural(waiting, 'change')} waiting</span></div>}<div className="foot"><button className="btn ink" onClick={() => back()}>Back to my board</button></div></State>;
}
function NotSynced() {
  const { waiting, syncError, syncing } = useStore();
  useEffect(() => { if (!waiting && !syncError) { toast('Everything is synced.', undefined, 'check'); back(); } }, [waiting, syncError]);
  const names = waitingNames();
  return <State><Picture icon="cloud" /><h1 className="h-m">Couldn't sync</h1><p className="muted">{syncError} Your changes are safe on this {deviceWord}.</p>{!!names.length && <div className="group" style={{ width: '100%', textAlign: 'left' }}>{names.slice(0, 4).map((n, i) => <Row key={i} icon="doc" title={n} />)}{names.length > 4 && <p className="small muted" style={{ padding: 10 }}>and {names.length - 4} more</p>}</div>}<div className="foot"><button className="btn ink" disabled={syncing} onClick={() => void sync()}>{syncing ? 'Trying…' : 'Try again'}</button><button className="btn" onClick={() => back()}>Keep working</button></div></State>;
}
function SignedOut() {
  const w = useStore((s) => s.waiting);
  return <State x={false}><Picture icon="lock" /><h1 className="h-m">You've been signed out</h1><p className="muted">This happens after a long break, or when you sign out everywhere. Everything on this {deviceWord} is still here{w ? `, with ${plural(w, 'change')} waiting to sync` : ''}.</p><div className="foot"><button className="btn ink" onClick={() => go('signin')}>Sign in again</button><button className="btn" onClick={async () => { if (await confirm({ title: 'Continue without an account?', text: 'This device keeps its copy, but it stops backing up.', ok: 'Continue' })) { await continueWithoutAccount(); go('board'); } }}>Use without an account</button></div></State>;
}
function SetUp() {
  const steps: [string, string][] = [['Create a free database', 'A MongoDB Atlas free cluster is enough. Copy its connection string.'], ['Add it to your site', 'Set MONGODB_URI and SESSION_SECRET in your Vercel environment variables.'], ['Choose how people sign in', 'An email sender (SMTP) or a Google client ID.']];
  return <State><Picture icon="settings" /><h1 className="h-m">Almost there</h1><p className="muted">This Pinboard works on its own already. Accounts and sync need three things from the person who runs it.</p><div className="group" style={{ width: '100%', textAlign: 'left' }}>{steps.map(([a, b], i) => <div key={a} className="item"><span className="tile sm"><b>{i + 1}</b></span><span className="tx"><b>{a}</b><span>{b}</span></span></div>)}</div><div className="foot"><button className="btn ink" onClick={() => window.open('https://github.com/fahadali63/pinboard/blob/main/INSTRUCTIONS.md', '_blank', 'noopener')}>Open the setup guide</button><button className="btn" onClick={() => back('welcome')}>Use on this device</button></div></State>;
}

export class Guard extends Component<{ children: ReactNode }, { e: Error | null }> {
  state = { e: null as Error | null };
  static getDerivedStateFromError(e: Error) { return { e }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() {
    const { e } = this.state;
    if (!e) return this.props.children;
    const text = `Pinboard ${VERSION}\n${location.hash.replace(/=[^&]+/g, '=…')}\n${e.stack ?? e.message}`;
    return <State x={false}><Picture icon="triangle-alert" /><h1 className="h-m">Something broke</h1><p className="muted">Your notes are safe. Reloading usually fixes it.</p><code className="chip sm quiet mono ell" style={{ maxWidth: '100%', display: 'block', lineHeight: '34px' }}>{e.message.slice(0, 80)}</code><div className="foot"><button className="btn ink" onClick={() => { location.hash = '#/board'; location.reload(); }}>Reload</button><button className="btn" onClick={() => void navigator.clipboard.writeText(text)}>Copy error details</button></div></State>;
  }
}

function useKeys() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const s = state();
      if (!s.started || document.querySelector('dialog.full, dialog.alert')) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (s.search) setState({ search: false }); else openSearch(); }
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') { e.preventDefault(); if (s.capture !== false) setState({ capture: false }); else openCapture(); }
      if (e.altKey && e.code === 'KeyN' && !mod) { e.preventDefault(); newNote(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
}
function useAndroidBack() {
  useEffect(() => {
    if (!isAndroid) return;
    const off = import('@capacitor/app').then(({ App: A }) => A.addListener('backButton', () => {
      const d = [...document.querySelectorAll('dialog[open]')].pop();
      if (d) { d.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
      const p = state().route.path;
      if (p.length <= 1 && ['board', 'welcome', undefined].includes(p[0])) void A.minimizeApp(); else back(p.length > 1 ? p[0] : 'board');
    }));
    return () => { void off.then((l) => l.remove()); };
  }, []);
}

const Drop = () => (useStore((x) => x.dropping) ? <div className="dropit" role="status"><Icon name="download" size={56} /><b className="d-m">Drop it here.</b><span>A photo, a PDF or a link. You see what it is before it's saved.</span></div> : null);
