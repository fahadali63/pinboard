import { useEffect, useState } from 'react';
import { useStore } from './lib/store';
import { configured } from './lib/supabase';
import { Sidebar } from './components/Sidebar';
import { useDrawer } from './components/useDrawer';
import { NotesColumn, NoteDetail } from './components/notes/NotesColumn';
import { RemindersColumn, ReminderSheet } from './components/reminders/Reminders';
import { DaysView } from './components/days/Days';
import { SettingsView } from './components/Settings';
import { ControlView } from './components/Control';
import { Capture } from './components/Capture';
import { Toasts } from './components/ui';
import { Icon } from './components/Icon';
import { Welcome } from './components/Account';
import { InfoView } from './components/Info';
import { isMac, pushState, enablePush } from './lib/device';

function readLocalTheme(): { theme: 'system' | 'light' | 'dark'; amoled: boolean } {
  try { return { theme: 'system', amoled: false, ...JSON.parse(localStorage.getItem('pinboard.theme') || '{}') }; } catch { return { theme: 'system', amoled: false }; }
}

function useTheme() {
  const pref = useStore((s) => s.profile?.settings.theme ?? readLocalTheme().theme);
  const amoled = useStore((s) => s.profile?.settings.amoled ?? readLocalTheme().amoled);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = pref === 'system' ? (mq.matches ? 'dark' : 'light') : pref;
      if (pref === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = pref;
      document.documentElement.dataset.resolvedTheme = resolved;
      if (resolved === 'dark' && amoled) document.documentElement.dataset.amoled = ''; else delete document.documentElement.dataset.amoled;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? (amoled ? '#000000' : '#191716') : '#EDEEE9');
      // Remember on this device so the next launch opens in the right theme before sign-in finishes.
      try { localStorage.setItem('pinboard.theme', JSON.stringify({ theme: pref, amoled })); } catch { /* private mode */ }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref, amoled]);
}

export function App() {
  const s = useStore();
  useTheme();
  const closeMenu = () => s.setPane('list');
  const swipe = useDrawer(s.pane === 'nav', closeMenu);
  const demo = import.meta.env.DEV && !!(window as unknown as { __demo?: boolean }).__demo;
  useEffect(() => { if (configured && !demo) s.init(); }, []);

  // ⌘K / Ctrl+K opens Capture, ⌘N / Alt+N a new note
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); s.setCapture(true); }
      if ((mod && e.altKey && e.key.toLowerCase() === 'n') || (e.altKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        s.go({ section: 'notes', filter: { type: 'all' } });
        s.createNote().then((n) => n && s.openNote(n.id));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // Clean ?reminder= / ?view= after reading them
  useEffect(() => { if (location.search && !demo) history.replaceState(null, '', location.pathname); }, []);
  useEffect(() => { document.title = s.info ? `${s.info === 'faq' ? 'FAQ' : s.info[0].toUpperCase() + s.info.slice(1)} · Pinboard` : 'Pinboard'; }, [s.info]);

  if (!configured && !demo) return <SetupNeeded />;
  if (!s.ready) return <Splash />;
  if (s.info) return <><InfoView /><Toasts /></>;
  if (!s.session && !s.guest) return <Welcome />;

  const v = s.view;
  // Board view fills the screen; opening a note replaces it (with a back button), like a gallery.
  const boardMode = v.section === 'notes' && (s.profile?.settings.notesView ?? 'grid') === 'grid';
  const wide = v.section !== 'notes' || boardMode;
  const tab = v.section === 'reminders' ? 'reminders' : v.section === 'days' ? 'days' : v.section === 'notes' ? 'notes' : 'more';
  const onBoard = v.section === 'notes' && v.filter.type === 'all';

  return (
    <>
      <div className={`app ${wide ? 'wide-list' : ''}`} data-pane={s.pane} {...swipe}>
        <Sidebar />
        <button className="drawer-scrim" aria-label="Close menu" tabIndex={s.pane === 'nav' ? 0 : -1} onClick={closeMenu} />
        {v.section === 'notes' && !(boardMode && s.noteId) && <NotesColumn />}
        {v.section === 'reminders' && <RemindersColumn />}
        {v.section === 'days' && <DaysView />}
        {v.section === 'settings' && <SettingsView />}
        {v.section === 'control' && <ControlView />}
        {v.section === 'notes' && (!boardMode || s.noteId) && <NoteDetail />}
      </div>
      {!s.online && !onBoard && <div className="toasts top"><div className="toast"><Icon name="alert" size={18} />Offline. Showing your last synced copy.</div></div>}
      {s.syncError && s.online && <div className="toasts top"><div className="toast">Couldn't sync: {s.syncError} <button onClick={() => s.loadAll()}>Try again</button></div></div>}
      <button className="capture-fab" onClick={() => s.setCapture(true)} aria-label={`Capture: type, talk, scan or draw (${isMac ? 'Command' : 'Control'} K)`} title={`Capture (${isMac ? '⌘K' : 'Ctrl K'})`}>
        <Icon name="plus" size={26} strokeWidth={2.25} />
      </button>
      <nav className="tabbar" aria-label="Sections">
        <button className="tab" aria-current={tab === 'notes' && onBoard ? 'page' : undefined} onClick={() => s.go({ section: 'notes', filter: { type: 'all' } })}><Icon name="board" />Board</button>
        <button className="tab" aria-current={tab === 'reminders' ? 'page' : undefined} onClick={() => s.go({ section: 'reminders', filter: { type: 'today' } })}><Icon name="bell" />Reminders</button>
        <button className="tab-fab" aria-label="Capture: type, talk, scan or draw" onClick={() => s.setCapture(true)}><Icon name="plus" strokeWidth={2.25} /></button>
        <button className="tab" aria-current={tab === 'days' ? 'page' : undefined} onClick={() => s.go({ section: 'days' })}><Icon name="calendar" />Dates</button>
        <button className="tab" aria-current={v.section === 'settings' || v.section === 'control' ? 'page' : undefined} onClick={() => s.go({ section: 'settings' })}><Icon name="gear" />Settings</button>
      </nav>
      {s.captureOpen && <Capture />}
      {s.reminderId && <ReminderSheet id={s.reminderId} />}
      {s.session && !s.guest && s.profile && !s.profile.settings.notifyAsked && <NotifyOnboarding />}
      <Toasts />
    </>
  );
}

/** Launch screen, as in the design: the pinned cards on ink. */
function Splash() {
  return (
    <div className="splash" aria-busy="true" aria-label="Pinboard is opening">
      <div className="splash-cards" aria-hidden="true"><span className="sc back" /><span className="sc front" /><span className="sc-pin" /></div>
      <img src="/brand/pinboard-wordmark-reversed.svg" alt="Pinboard" width={124} height={34} onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
      <p>Everything you keep, held by one pin.</p>
    </div>
  );
}

/** Asked once after the first sign-in: why notifications help, then the browser prompt. */
function NotifyOnboarding() {
  const s = useStore();
  const [state, setState] = useState<string>('');
  useEffect(() => { pushState().then(setState); }, []);
  if (!state || state === 'on' || state === 'unsupported' || state === 'no-key') return null;
  const done = () => s.updateSettings({ notifyAsked: true });
  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
      <div className="onboard-inner">
        <div className="dots" aria-hidden="true"><i /><i className="on" /><i /></div>
        <div className="mock-notif" aria-hidden="true">
          <div className="mn-head"><img src="/icons/app-icon-192.png" alt="" width={18} height={18} /><span>PINBOARD</span><span className="mn-time">now</span></div>
          <b>Bring onions</b>
          <span className="mn-sub">Today at 6:00 PM · Groceries</span>
          <div className="mn-actions"><span>Done</span><span>Snooze 1 hour</span></div>
        </div>
        <h1 id="onboard-title">Never miss a reminder</h1>
        <p>Pinboard only notifies you about things you asked to be reminded of. Mark them done or snooze them right from the notification.</p>
        {state === 'needs-install' && <p className="banner">On iPhone, first tap Share, then Add to Home Screen, and open Pinboard from there.</p>}
        {state === 'denied' && <p className="banner">Notifications are blocked for this site. Allow them in your browser's site settings.</p>}
        <div className="onboard-actions">
          {state === 'off' && <button className="btn primary big" onClick={async () => {
            try { await enablePush(s.profile!.id); await s.updateSettings({ pushReminders: true, notifyAsked: true }); s.toast('Done. Notifications are on for this device.'); }
            catch (e) { s.toast((e as Error).message); done(); }
          }}>Turn on notifications</button>}
          <button className="btn quiet big" onClick={done}>Not now</button>
        </div>
      </div>
    </div>
  );
}

function SetupNeeded() {
  return (
    <main className="gate">
      <div className="gate-card">
        <img className="lockup on-light" src="/brand/pinboard-lockup-horizontal.svg" alt="Pinboard" width={220} height={55} />
        <img className="lockup on-dark" src="/brand/pinboard-lockup-horizontal-reversed.svg" alt="Pinboard" width={220} height={55} />
        <h1>Almost there</h1>
        <p>Pinboard needs its Supabase connection before it can open.</p>
        <ol className="steps">
          <li>Create a project at supabase.com, then run <code className="k">supabase/schema.sql</code> in its SQL Editor.</li>
          <li>Copy the Project URL and anon key into <code className="k">.env</code> as <code className="k">VITE_SUPABASE_URL</code> and <code className="k">VITE_SUPABASE_ANON_KEY</code> (on Netlify: Site configuration → Environment variables).</li>
          <li>Restart the dev server or redeploy.</li>
        </ol>
        <p className="small">The full checklist is in <code className="k">SETUP.md</code>.</p>
      </div>
    </main>
  );
}
