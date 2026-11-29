import { useEffect } from 'react';
import { useStore } from './lib/store';
import { configured } from './lib/supabase';
import { Sidebar } from './components/Sidebar';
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
import { isMac } from './lib/device';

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
  if (!s.ready) return <div className="gate" aria-busy="true"><img src="/brand/pinboard-mark.svg" alt="Pinboard" width={56} height={56} /></div>;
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
      <div className={`app ${wide ? 'wide-list' : ''}`} data-pane={s.pane}>
        <Sidebar />
        {v.section === 'notes' && !(boardMode && s.noteId) && <NotesColumn />}
        {v.section === 'reminders' && <RemindersColumn />}
        {v.section === 'days' && <DaysView />}
        {v.section === 'settings' && <SettingsView />}
        {v.section === 'control' && <ControlView />}
        {v.section === 'notes' && (!boardMode || s.noteId) && <NoteDetail />}
      </div>
      {!s.online && <div className="toasts top"><div className="toast"><Icon name="alert" size={18} />Offline. Showing your last synced copy.</div></div>}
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
      <Toasts />
    </>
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
