import { useEffect, useState } from 'react';
import { useStore } from './lib/store';
import { configured, supabase } from './lib/supabase';
import { Sidebar } from './components/Sidebar';
import { NotesColumn, NoteDetail } from './components/notes/NotesColumn';
import { RemindersColumn, ReminderSheet } from './components/reminders/Reminders';
import { DaysView } from './components/days/Days';
import { SettingsView } from './components/Settings';
import { ControlView } from './components/Control';
import { Capture } from './components/Capture';
import { Toasts } from './components/ui';
import { Icon } from './components/Icon';
import { readLegacyLocal } from './lib/legacy';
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

  if (!configured && !demo) return <SetupNeeded />;
  if (!s.ready) return <div className="gate" aria-busy="true"><img src="/brand/pinboard-mark.svg" alt="Pinboard" width={56} height={56} /></div>;
  if (!s.session) return <SignIn />;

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
      <LegacyPrompt />
      <Toasts />
    </>
  );
}

/** One-time nudge when Keepsake v1 dates are sitting in this browser. */
function LegacyPrompt() {
  const s = useStore();
  const [hidden, setHidden] = useState(false);
  const legacy = readLegacyLocal();
  if (hidden || !legacy || !s.profile || s.profile.settings.legacyImported || s.view.section === 'settings') return null;
  return (
    <div className="toasts top">
      <div className="toast">
        <span>Found {legacy.events?.length ?? 0} {legacy.events?.length === 1 ? 'date' : 'dates'} from Keepsake.</span>
        <button onClick={() => { s.go({ section: 'settings' }); setHidden(true); }}>Bring them over</button>
        <button onClick={() => { s.updateSettings({ legacyImported: true }); setHidden(true); }} style={{ color: 'inherit', opacity: 0.7 }}>Not now</button>
      </div>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const redirectTo = location.origin;
  return (
    <main className="gate">
      <div className="gate-card">
        <img className="lockup on-light" src="/brand/pinboard-lockup-horizontal.svg" alt="Pinboard" width={220} height={55} />
        <img className="lockup on-dark" src="/brand/pinboard-lockup-horizontal-reversed.svg" alt="Pinboard" width={220} height={55} />
        <h1>Everything you keep, held by one pin.</h1>
        <p>Notes, scans, handwriting, reminders and the dates that matter. Type, talk, or send it on WhatsApp.</p>
        <button className="google" onClick={async () => {
          const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
          if (error) setErr(error.message);
        }}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          Continue with Google
        </button>
        <div className="or">or</div>
        {sent ? <p>Check <b>{email}</b> for a sign-in link.</p> : (
          <form style={{ display: 'flex', gap: 8 }} onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
            if (error) setErr(error.message); else setSent(true);
          }}>
            <input className="input" type="email" required placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
            <button className="btn" type="submit">Email me a link</button>
          </form>
        )}
        {err && <p style={{ color: 'var(--danger)' }}>{err}</p>}
      </div>
    </main>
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
