import type { ReactNode } from 'react';
import { useStore, type InfoPage } from '../lib/store';
import { Icon } from './Icon';

const TABS: { id: InfoPage; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'help', label: 'Help' },
  { id: 'faq', label: 'FAQ' },
  { id: 'privacy', label: 'Privacy' },
];

/** About, Help, FAQ and Privacy. Open to everyone, signed in or not, at /about, /help, /faq, /privacy. */
export function InfoView() {
  const s = useStore();
  const page = s.info ?? 'about';
  return (
    <div className="info">
      <header className="info-head">
        <button className="info-logo" onClick={() => s.showInfo(null)} aria-label="Back to Pinboard">
          <img className="on-light" src="/brand/pinboard-lockup-horizontal.svg" alt="Pinboard" width={124} height={31} />
          <img className="on-dark" src="/brand/pinboard-lockup-horizontal-reversed.svg" alt="Pinboard" width={124} height={31} />
        </button>
        <button className="btn sm" onClick={() => s.showInfo(null)}><Icon name="left" size={18} />Back to Pinboard</button>
      </header>
      <nav className="info-tabs" aria-label="Pages">
        <div className="seg">
          {TABS.map((t) => <button key={t.id} aria-pressed={page === t.id} aria-current={page === t.id ? 'page' : undefined} onClick={() => s.showInfo(t.id)}>{t.label}</button>)}
        </div>
      </nav>
      <main className="info-scroll">
        <article className="prose">
          {page === 'about' && <About />}
          {page === 'help' && <Help />}
          {page === 'faq' && <Faq />}
          {page === 'privacy' && <Privacy />}
        </article>
        <footer className="legal">© {new Date().getFullYear()} Pinboard. All rights reserved.</footer>
      </main>
    </div>
  );
}

function About() {
  return <>
    <h1>About Pinboard</h1>
    <p className="lede">One place for the things you keep: notes, scans, handwriting, reminders and the dates that matter.</p>
    <h2>What it does</h2>
    <dl className="feature-list">
      <dt>Board</dt><dd>Typed, checklist, scanned and handwritten notes as cards in six paper colours. Pin what matters.</dd>
      <dt>Reminders</dt><dd>Times, repeats, early alerts, priorities, subtasks and lists, with Done and Snooze right in the notification.</dd>
      <dt>Dates</dt><dd>Birthdays, anniversaries and special days for the people in your life, with countdowns, ages and gift ideas.</dd>
      <dt>Capture</dt><dd>Type or say "remind me to call the bank at 5" and Pinboard fills in the details. Nothing is saved until you tap Save.</dd>
      <dt>Smart search</dt><dd>Finds things by meaning. Search "dentist" and find the note that says "teeth cleaning on Friday".</dd>
      <dt>Math in notes</dt><dd>End a line with = and the answer appears. Name values and reuse them on later lines.</dd>
    </dl>
    <h2>Built with</h2>
    <p>React and TipTap in the browser, Supabase for accounts and storage, Google Gemini for Capture, reading and smart search, and Netlify for hosting. Pinboard installs to your home screen and works offline with your last synced copy.</p>
  </>;
}

function Help() {
  return <>
    <h1>Help</h1>
    <Step n="1" title="Add anything">Tap the brass + button, or press Ctrl K (⌘K on Mac). Type or talk in plain words: "Add milk and eggs to groceries", "Pay rent on the 1st every month". Check the card and tap Save.</Step>
    <Step n="2" title="Write a note">Tap the pencil on the Board. Use the toolbar for checklists, tables, photos, scans, drawings and recordings. End a line with = to calculate it.</Step>
    <Step n="3" title="Scan a document">In Capture, tap Scan. Pinboard finds the page edges; drag the corners if needed, pick a filter and add more pages. The text becomes searchable.</Step>
    <Step n="4" title="Set reminders">Open Reminders, type in the last row and press Enter. Tap a reminder to set a time, repeat, early alert, priority, link or subtasks.</Step>
    <Step n="5" title="Track dates">Open Dates and add birthdays and anniversaries. Under Set up, choose who you celebrate and which special days to follow.</Step>
    <Step n="6" title="Get alerts">Settings, then Notifications. On iPhone, first add Pinboard to your Home Screen from Safari's Share menu, then open it from there.</Step>
    <Step n="7" title="Find anything">Tap the search icon at the top right of the Board. Signed-in accounts also get Smart matches, found by meaning.</Step>
    <h2>Keyboard shortcuts</h2>
    <table className="keys">
      <tbody>
        <tr><td><kbd>Ctrl</kbd> <kbd>K</kbd></td><td>Capture</td></tr>
        <tr><td><kbd>Alt</kbd> <kbd>N</kbd></td><td>New note</td></tr>
        <tr><td><kbd>Tab</kbd></td><td>Keep a math answer in the note</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Close a sheet or search</td></tr>
      </tbody>
    </table>
  </>;
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return <section className="step"><span className="step-n" aria-hidden="true">{n}</span><div><h2>{title}</h2><p>{children}</p></div></section>;
}

const FAQ: [string, ReactNode][] = [
  ['Do I need an account?', 'No. Tap Skip for now and everything is kept in this browser. There is no backup that way, and Capture, scan reading, smart search and closed-app alerts need an account. Sign in later and what you made is backed up automatically.'],
  ['How is my data backed up?', 'When you are signed in, every change is saved to your account straight away, so there is nothing to remember. You can also download everything as a file from Settings, Your data.'],
  ['What happens to notes I made before signing in?', 'The first time you sign in on that browser, Pinboard uploads them to your account and keeps a copy in the browser until the upload succeeds.'],
  ['Who can see my notes?', 'Only you. Every row in the database is locked to its owner. Locked notes are encrypted on your device with your notes password before they are uploaded.'],
  ['What is smart search?', 'Pinboard turns each note, reminder and date into a list of numbers that describe its meaning. Searching compares meanings, so different words for the same thing still match. Locked notes are never included.'],
  ['Can smart search replace the AI in Capture?', 'Not on its own. Smart search finds what you already saved. Capture has to understand new requests, like which day "next Friday" is or whether you want a note or a reminder. Capture uses smart search to show similar items you already have, so you can avoid duplicates.'],
  ['Why do I not get notifications on iPhone?', 'iPhone only allows notifications for web apps added to the Home Screen. Open Pinboard in Safari, tap Share, then Add to Home Screen, open it from there and turn on notifications in Settings.'],
  ['I forgot my notes password', 'It cannot be recovered. Locked notes are encrypted with it on your device and nobody else has the key.'],
  ['How do I delete everything?', 'Delete notes, reminders and dates from the app; deleted notes are removed for good after 30 days. To close the account itself, contact the owner of this Pinboard.'],
  ['Can I see Pinboard in my calendar?', 'Yes. In Settings, Calendars, turn on Show Pinboard in your calendar, then tap Add to Google Calendar, or Apple or Outlook. Reminders with a time and your Dates appear there and update by themselves. You can also connect your own calendars so today’s events show on the Board and in Today.'],
  ['Does it work offline?', 'Yes, for reading. Pinboard shows your last synced copy. Changes need a connection; guest mode works fully offline.'],
];

function Faq() {
  return <>
    <h1>Frequently asked questions</h1>
    <div className="faq">
      {FAQ.map(([q, a]) => (
        <details key={q}>
          <summary>{q}<Icon name="down" size={18} /></summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  </>;
}

function Privacy() {
  return <>
    <h1>Privacy policy</h1>
    <p className="muted">Last updated 29 November 2026</p>
    <p>Pinboard is a personal notes and reminders app. This page explains what it stores, where, and why.</p>
    <h2>What Pinboard stores</h2>
    <ul>
      <li><b>Account.</b> Your email address. With Google sign-in, also your name and profile photo from Google, to show who is signed in.</li>
      <li><b>Your content.</b> Notes, checklists, drawings, reminders, lists, dates, attached files, scans and recordings you add.</li>
      <li><b>Settings.</b> Time zone, theme and notification choices.</li>
      <li><b>Usage counts.</b> How many AI requests you made today, to apply a daily limit. Not what they said.</li>
    </ul>
    <h2>Where it is kept</h2>
    <p>Signed-in data is stored with Supabase (database and file storage) and protected by row level security, so each account can only read its own rows. Files are private and opened through links that expire after an hour. Without an account, data stays in your browser's local storage and is never sent anywhere.</p>
    <h2>AI processing</h2>
    <p>When you use Capture, scan reading, handwriting conversion, voice transcription or smart search, the text, image or audio involved is sent to Google's Gemini API to be understood, and smart search stores a numeric summary (an embedding) of each item. Locked notes are never sent. Google processes this under its Gemini API terms.</p>
    <h2>Notifications</h2>
    <p>If you turn on notifications, your browser gives Pinboard a push address for this device. It is used only to send your reminders and date alerts, and is deleted when you turn notifications off or the browser revokes it.</p>
    <h2>What Pinboard does not do</h2>
    <ul>
      <li>No advertising, no analytics trackers, no selling or sharing of data.</li>
      <li>No reading of your content by people. Server code only touches your data to do what you asked.</li>
    </ul>
    <h2>Your choices</h2>
    <ul>
      <li>Download everything from Settings, Your data.</li>
      <li>Delete any item; deleted notes are removed for good after 30 days.</li>
      <li>Use Pinboard without an account, with no data leaving your device.</li>
      <li>Sign out on any device from the account menu.</li>
    </ul>
    <h2>Security</h2>
    <p>Connections are encrypted (HTTPS with HSTS). Server keys never reach the browser. Locked notes use AES-GCM encryption with a key derived from your notes password on your device.</p>
  </>;
}
