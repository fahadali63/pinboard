// The one place app data lives. Every change is saved on the device first and shown at once.
// With an account it also goes into a queue that syncs; without one it simply stays here.
import { create } from 'zustand';
import type { Comment, Folder, Goal, KeepDate, TimeRow, Note, Profile, ProfileSettings, Reminder, ReminderList, SyncRow, Table } from '../../shared/types';
import type { Entry, Expense, Person } from '../../shared/money';
import { reached, spent } from '../../shared/goals';
import { nextDue } from '../../shared/recur';
import { tick } from '../../shared/habits';
import { guessTimezone, localParts, ymdOf } from '../../shared/time';
import { textToDoc } from '../../shared/doc';
import * as idb from './idb';
import type { OpRec, RowRec } from './idb';
import { api, ApiError, getSession, loadConfig, setSession, whenExpired, type ServerConfig, type Session, type User } from './api';
import { removeFiles, uploadWaiting } from './files';
import { forgetKey } from './crypto';
import { fmtWhen, plural } from './format';

export type Toast = { id: number; text: string; icon?: 'check' | 'info'; action?: { label: string; run: () => void } };
export type Seed = { text?: string; voice?: boolean } | null;
export type Tool = 'scan' | 'draw' | 'record';
export type Route = { path: string[]; query: URLSearchParams };

type Data = { folders: Folder[]; notes: Note[]; reminders: Reminder[]; lists: ReminderList[]; dates: KeepDate[]; profile: Profile; people: Person[]; entries: Entry[]; expenses: Expense[]; goals: Goal[]; times: TimeRow[]; comments: Comment[] };
/** A list someone asked this person to join, and one this person sent. */
export type Invite = { list: string; name: string; by: string; avatar?: import('../../shared/avatar').Avatar | null; people: number; at: string };
export type Sent = { list: string; email: string; at: string };
type State = Data & {
  ready: boolean;
  /** The first-run screens were passed: with an account or without one. */
  started: boolean;
  session: Session | null;
  /** Signed in before, but the session ended. Data on the device is untouched. */
  expired: boolean;
  config: ServerConfig | null;
  online: boolean;
  syncing: boolean;
  /** The first download for an account that is new on this device. */
  firstSync: boolean;
  syncError: string | null;
  lastSync: number | null;
  waiting: number;
  route: Route;
  capture: Seed | false;
  search: boolean;
  tool: Tool | null;
  /** Something shared to Pinboard, waiting for a yes. */
  incoming: import('./incoming').Incoming | null;
  /** Something is being dragged over the window. */
  dropping: boolean;
  makingList: boolean;
  invites: Invite[];
  sent: Sent[];
  toasts: Toast[];
  update: (() => void) | null;
};

const keyOf = (t: Table, id: string) => `${t}:${id}`;
const parseRoute = (): Route => {
  const [p, q] = location.hash.replace(/^#\/?/, '').split('?');
  return { path: p.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } }), query: new URLSearchParams(q ?? '') };
};
const emptyProfile = (): Profile => ({ display_name: null, timezone: guessTimezone(), settings: {} });
const blank = (): Data => ({ folders: [], notes: [], reminders: [], lists: [], dates: [], profile: emptyProfile(), people: [], entries: [], expenses: [], goals: [], times: [], comments: [] });
const started = () => { try { return localStorage.getItem('pinboard.started') === '1'; } catch { return false; } };

export const useStore = create<State>(() => ({
  ready: false, started: started(), session: getSession(), expired: false, config: null,
  ...blank(),
  online: navigator.onLine, syncing: false, firstSync: false, syncError: null, lastSync: null, waiting: 0,
  route: parseRoute(), capture: false, search: false, tool: null, incoming: null, dropping: false, makingList: false, invites: [], sent: [], toasts: [], update: null,
}));
const set = useStore.setState;
export const state = useStore.getState;

// ── Moving around ──

export function go(to: string, opts: { replace?: boolean } = {}) {
  const hash = `#/${to.replace(/^(\/app\/)?#?\/?/, '')}`;
  if (hash === location.hash) return;
  if (opts.replace) { history.replaceState(history.state, '', hash); set({ route: parseRoute() }); }
  else { history.pushState({ in: true }, '', hash); set({ route: parseRoute() }); }
}
/** Back to where the person came from, or to `fallback` when they opened this page directly. */
export function back(fallback = 'board') {
  if ((history.state as { in?: boolean } | null)?.in) history.back(); else go(fallback, { replace: true });
}
export function start() {
  try { localStorage.setItem('pinboard.started', '1'); } catch { /* ignore */ }
  set({ started: true });
}

let toastId = 0;
export function toast(text: string, action?: Toast['action'], icon: Toast['icon'] = action ? 'check' : undefined) {
  const id = ++toastId;
  set({ toasts: [...state().toasts.slice(-1), { id, text, action, icon }] });
  setTimeout(() => dismissToast(id), action ? 7000 : 4000);
}
export const dismissToast = (id: number) => set({ toasts: state().toasts.filter((t) => t.id !== id) });

// ── Saving on the device ──

const TAB = crypto.randomUUID();
const revs = new Map<string, number>();
let pending = new Map<string, OpRec>();
let inflight = new Map<string, OpRec>();
/** The account this device's data belongs to; null while it is used without one. */
let owner: string | null = null;
let cursor = 0;
/** Raised when the app learns new kinds of rows. Then everything is asked for once more: the server held those back. */
const SCHEMA = 3;
let refill = true;

const bc = 'BroadcastChannel' in window ? new BroadcastChannel('pinboard') : null;
type Msg = { t: Table; id: string; data: Record<string, unknown> | null }[] | 'signout';
bc?.addEventListener('message', (e: MessageEvent<Msg>) => {
  if (e.data === 'signout') location.reload();
  else apply(e.data);
});

/** Puts rows into the screen's state. `data: null` removes one. */
function apply(rows: { t: Table; id: string; data: Record<string, unknown> | null }[]) {
  const next: Partial<Record<Table, unknown>> = {};
  for (const r of rows) {
    if (r.t === 'profile') { if (r.data) next.profile = { ...emptyProfile(), ...(next.profile as Profile ?? state().profile), ...r.data }; continue; }
    const cur = (next[r.t] ?? state()[r.t]) as { id: string }[];
    const i = cur.findIndex((x) => x.id === r.id);
    if (!r.data) { if (i >= 0) next[r.t] = cur.filter((x) => x.id !== r.id); continue; }
    const row = { ...r.data, id: r.id };
    if (i < 0) next[r.t] = [...cur, row]; else { const copy = cur.slice(); copy[i] = row; next[r.t] = copy; }
  }
  set(next as Partial<State>);
}

const rowOf = (t: Table, id: string): Record<string, unknown> | null => {
  if (t === 'profile') return { ...state().profile };
  const r = (state()[t] as { id: string }[]).find((x) => x.id === id);
  if (!r) return null;
  const { id: _id, ...data } = r;
  return data;
};
const count = () => set({ waiting: new Set([...pending.keys(), ...inflight.keys()]).size });

function merge(a: OpRec | undefined, b: OpRec): OpRec {
  if (!a || a.op !== 'set' || b.op !== 'set') return b;
  // Settings count from where the first unsent change started. Without a start on both sides they are sent whole.
  const base = !b.patch?.settings ? a.base : !a.patch?.settings ? b.base : b.base && a.base;
  const { base: _b, ...op } = b;
  return { ...op, patch: { ...a.patch, ...b.patch }, ...(base ? { base } : {}) };
}

const PROFILE = keyOf('profile', 'me');
/** Puts the settings changed here (what differs from `base`) on top of `current`, which may hold changes from other devices. */
function rebase(o: OpRec, current: Record<string, unknown> = {}): OpRec {
  const mine = o.patch?.settings as Record<string, unknown> | undefined;
  if (!o.base || !mine) return o;
  const settings = { ...current }, base = { ...current };
  for (const k of new Set([...Object.keys(o.base), ...Object.keys(mine)])) {
    if (JSON.stringify(o.base[k]) !== JSON.stringify(mine[k])) { settings[k] = mine[k]; base[k] = o.base[k]; }
  }
  return { ...o, patch: { ...o.patch, settings }, base };
}

const failed = (e: unknown) => {
  console.error('storage', e);
  toast(/quota/i.test(String((e as Error)?.name)) ? 'This device is out of space for Pinboard. Delete some scans or recordings.' : "Couldn't save on this device. Check that your browser allows storage for Pinboard.");
};

type Change = { t: Table; id: string; patch: Record<string, unknown> | null; whole?: boolean };
/** Every edit in the app ends up here. `patch: null` deletes. */
export function write(all: Change[]) {
  // Something deleted in the meantime stays deleted: only a whole row can bring it back.
  const changes = all.filter((c) => !c.patch || c.whole || c.t === 'profile' || rowOf(c.t, c.id));
  if (!changes.length) return;
  const base = state().profile.settings as Record<string, unknown>;
  const shown = changes.map((c) => ({ t: c.t, id: c.id, data: c.patch ? { ...(c.whole ? {} : rowOf(c.t, c.id)), ...c.patch } : null }));
  apply(shown);
  bc?.postMessage(shown);
  const queue = !!owner || !!getSession();
  const ops = queue ? changes.map((c): OpRec => ({
    k: keyOf(c.t, c.id), tab: TAB, t: c.t, id: c.id, at: Date.now(), ...(c.patch ? { op: 'set', patch: c.patch } : { op: 'del' }),
    ...(c.t === 'profile' && !c.whole && c.patch?.settings ? { base } : {}),
  })) : [];
  for (const o of ops) pending.set(o.k, merge(pending.get(o.k), o));
  // Worked out now: a sync may take these out of `pending` before the storage opens.
  const unsent = ops.map((o) => merge(inflight.get(o.k), pending.get(o.k)!));
  if (queue) { count(); scheduleSync(); }
  void idb.tx(['rows', 'ops'], 'readwrite', (o) => {
    for (const r of shown) {
      const k = keyOf(r.t, r.id);
      if (r.data) o('rows').put({ k, t: r.t, id: r.id, rev: revs.get(k) ?? 0, data: r.data } satisfies RowRec); else o('rows').delete(k);
    }
    for (const x of unsent) o('ops').put(x);
  }).catch(failed);
}
const now = () => new Date().toISOString();

// ── Syncing with the account ──

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;
let retry = 0;
const scheduleSync = (ms = 700) => { clearTimeout(timer); timer = setTimeout(() => void sync(), ms); };

export function sync(): Promise<void> {
  if (running) { again = true; return running; }
  if (!getSession() || state().expired) return Promise.resolve();
  running = (async () => {
    set({ syncing: true });
    try {
      await round();
      if (refill) { refill = false; await idb.setMeta('schema', SCHEMA); }
      retry = 0;
      set({ syncError: null, lastSync: Date.now(), firstSync: false });
      if (Date.now() - asked > 120e3) void loadInvites();
      void uploadWaiting().catch((e: ApiError) => { if (e.code === 'full') toast(e.message); });
    } catch (e) {
      for (const [k, o] of inflight) pending.set(k, pending.has(k) ? merge(o, pending.get(k)!) : o);
      inflight = new Map(); count();
      const err = e as ApiError;
      set({ syncError: err.message, firstSync: false });
      if (err.code !== 'signin' && err.code !== 'setup') scheduleSync(Math.min(60e3, 3000 * 2 ** retry++));
    } finally {
      set({ syncing: false });
      running = null;
      if (again) { again = false; if (!state().syncError) scheduleSync(100); }
    }
  })();
  return running;
}

let asked = 0;
/** Invitations are not rows, so they are asked for on their own: every two minutes, and when the Inbox opens. */
export async function loadInvites() {
  if (!getSession() || state().expired) return;
  asked = Date.now();
  try { const r = await api<{ invites: Invite[]; sent: Sent[] }>('/api/share', { mine: true }); set({ invites: r.invites ?? [], sent: r.sent ?? [] }); } catch { /* next time */ }
}

async function round() {
  const user = getSession()!.user.id;
  const adopting = owner !== user;
  if (adopting) { await pull([]); await adopt(user); }
  for (let first = true; first || pending.size; first = false) {
    // Settings travel as one piece, so see what other devices changed before sending them.
    if (pending.get(PROFILE)?.base) await pull([]);
    // Send a few megabytes at a time.
    const batch: OpRec[] = [];
    let bytes = 0;
    for (const o of pending.values()) {
      bytes += new Blob([JSON.stringify(o.patch ?? '')]).size;
      if (batch.length && (bytes > 3_000_000 || batch.length >= 300)) break;
      batch.push(o);
    }
    for (const o of batch) { pending.delete(o.k); inflight.set(o.k, o); }
    await pull(batch);
    inflight = new Map();
    await idb.tx(['ops'], 'readwrite', (s) => { for (const o of batch) { const p = pending.get(o.k); if (p) s('ops').put(p); else s('ops').delete([TAB, o.k]); } });
    count();
  }
}

async function pull(batch: OpRec[]) {
  let changes = batch.map(({ t, id, op, patch }) => ({ t, id, op, ...(patch ? { patch } : {}) }));
  for (let more = true; more;) {
    const out = await api<{ rows: SyncRow[]; cursor: number; more: boolean }>('/api/sync', { since: cursor, changes, v: SCHEMA });
    changes = [];
    receive(out.rows);
    cursor = out.cursor; more = out.more;
  }
}

function receive(rows: SyncRow[]) {
  const shown: { t: Table; id: string; data: Record<string, unknown> | null }[] = [];
  const disk: { k: string; rev: number; rec: RowRec | null }[] = [];
  let top = cursor;
  let unsent: OpRec | undefined;
  for (const r of rows) {
    top = Math.max(top, r.rev);
    const k = keyOf(r.t, r.id);
    if (r.rev <= (revs.get(k) ?? 0)) continue;
    revs.set(k, r.rev);
    let mine = pending.get(k);
    if (mine?.base && r.data) { mine = rebase(mine, r.data.settings as Record<string, unknown>); pending.set(k, mine); unsent = merge(inflight.get(k), mine); }
    if (mine?.op === 'del' || (r.deleted && mine?.patch?.created_at)) continue; // a newer local change wins
    if (r.deleted) { pending.delete(k); shown.push({ t: r.t, id: r.id, data: null }); disk.push({ k, rev: r.rev, rec: null }); continue; }
    const data = { ...r.data, ...mine?.patch };
    shown.push({ t: r.t, id: r.id, data });
    disk.push({ k, rev: r.rev, rec: { k, t: r.t, id: r.id, rev: r.rev, data } });
  }
  if (shown.length) apply(shown);
  void idb.putServerRows(disk, top, unsent).catch(failed);
}

/** First sign-in on this device: what was made here without an account joins the account. */
async function adopt(user: string) {
  const s = state();
  const fresh = (t: Table, id: string) => !revs.get(keyOf(t, id));
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const moved = new Map<string, string>();
  const drop: Change[] = [];
  const put: Change[] = [];
  for (const t of ['lists', 'folders'] as const) {
    const rows = s[t] as { id: string; name: string }[];
    const theirs = rows.filter((x) => !fresh(t, x.id));
    for (const x of rows.filter((y) => fresh(t, y.id))) {
      const twin = theirs.find((y) => same(y.name, x.name));
      const used = t === 'lists' ? s.reminders.some((r) => r.list_id === x.id) : s.notes.some((n) => n.folder_id === x.id);
      if (twin) moved.set(x.id, twin.id);
      if (twin || (!used && theirs.length)) drop.push({ t, id: x.id, patch: null });
      else put.push({ t, id: x.id, patch: rowOf(t, x.id), whole: true });
    }
  }
  let n = 0;
  for (const t of ['notes', 'reminders', 'dates', 'people', 'entries', 'expenses', 'goals', 'times'] as const) for (const x of s[t]) if (fresh(t, x.id)) {
    const patch = rowOf(t, x.id)!;
    if (t === 'notes' && moved.has(patch.folder_id as string)) patch.folder_id = moved.get(patch.folder_id as string);
    if (t === 'reminders' && moved.has(patch.list_id as string)) patch.list_id = moved.get(patch.list_id as string);
    put.push({ t, id: x.id, patch, whole: true }); n++;
  }
  const cloud = !fresh('profile', 'me');
  if (!cloud) put.push({ t: 'profile', id: 'me', patch: { display_name: s.profile.display_name ?? getSession()!.user.name, timezone: s.profile.timezone, settings: s.profile.settings }, whole: true });
  owner = user;
  await idb.setMeta('owner', user);
  write(put);
  // Leftover starter lists never reached the account, so they only go from this device.
  apply(drop.map((d) => ({ t: d.t, id: d.id, data: null })));
  for (const d of drop) pending.delete(keyOf(d.t, d.id));
  count();
  await idb.tx(['rows', 'ops'], 'readwrite', (o) => { for (const d of drop) { const k = keyOf(d.t, d.id); o('rows').delete(k); o('ops').delete([TAB, k]); } });
  if (n) toast(`${plural(n, 'item')} from this device ${n === 1 ? 'is' : 'are'} now in your account.`);
}

// ── Starting up ──

let seenBefore = false;
export async function boot() {
  addEventListener('hashchange', () => set({ route: parseRoute() }));
  addEventListener('popstate', () => set({ route: parseRoute() }));
  addEventListener('online', () => { set({ online: true }); void sync(); refreshConfig(); });
  addEventListener('offline', () => set({ online: false }));
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sync(); });
  setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) void sync(); }, 30e3);
  whenExpired(() => set({ expired: true }));
  try {
    const [rows, ops, own, cur, schema] = await Promise.all([idb.all<RowRec>('rows'), idb.all<OpRec>('ops'), idb.get<string>('meta', 'owner'), idb.get<number>('meta', 'cursor'), idb.get<number>('meta', 'schema')]);
    refill = (schema ?? 1) < SCHEMA;
    seenBefore = !!cur;
    owner = own ?? null; cursor = refill ? 0 : cur ?? 0;
    for (const r of rows) if (r.rev) revs.set(r.k, r.rev);
    load(rows);
    await adoptOps(ops);
    if (!rows.length) seed();
  } catch (e) { failed(e); seed(); }
  void navigator.storage?.persist?.();
  if (getSession()) start();
  set({ ready: true, firstSync: !!getSession() && !seenBefore });
  // Without an account nobody else empties Recently Deleted.
  const old = state().notes.filter((n) => n.trashed_at && Date.now() - Date.parse(n.trashed_at) > 30 * 864e5);
  if (!owner) for (const n of old) purgeNote(n.id);
  refreshConfig();
  void sync();
  if (getSession()) void me();
}
const refreshConfig = () => void loadConfig().then((config) => set({ config })).catch(() => undefined);

function load(rows: RowRec[]) {
  const d = blank();
  for (const r of rows) {
    if (r.t === 'profile') d.profile = { ...d.profile, ...r.data };
    else (d[r.t] as unknown[]).push({ ...r.data, id: r.id });
  }
  set(d);
}

/** Unsent changes of tabs that have since closed are taken over; a tab that is still open sends its own. */
async function adoptOps(ops: OpRec[]) {
  let alive = new Set<string>();
  if (navigator.locks) {
    void navigator.locks.request(`tab:${TAB}`, () => new Promise(() => undefined));
    alive = new Set((await navigator.locks.query()).held?.map((l) => l.name!.replace(/^tab:/, '')));
  }
  // Oldest first, so the newest edit ends on top. Changes saved by an older version have no time and count as oldest.
  const mine = ops.filter((o) => !alive.has(o.tab)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  if (!mine.length) return;
  for (const o of mine) pending.set(o.k, merge(pending.get(o.k), { ...o, tab: TAB }));
  const settings = pending.get(PROFILE);
  if (settings) pending.set(PROFILE, rebase(settings, state().profile.settings as Record<string, unknown>));
  await idb.tx(['ops'], 'readwrite', (s) => { for (const o of mine) s('ops').delete([o.tab, o.k]); for (const o of pending.values()) s('ops').put(o); });
  count();
}

/** A new device starts with two lists, or with what an older Pinboard kept in this browser. */
function seed() {
  const at = now();
  const old = readOld();
  if (old) {
    write(old);
    try {
      for (const k of ['pinboard.local.v1', 'pinboard.cache.v1']) { const v = localStorage.getItem(k); if (v) { localStorage.removeItem(k); localStorage.setItem(`${k}.moved`, v); } }
      localStorage.removeItem('pinboard.mode');
    } catch { /* the copy is optional */ }
    start();
    return;
  }
  write([
    { t: 'lists', id: crypto.randomUUID(), whole: true, patch: { name: 'Reminders', color: 'blue', sort: 0, created_at: at } },
    { t: 'lists', id: crypto.randomUUID(), whole: true, patch: { name: 'Groceries', color: 'green', sort: 1, created_at: at } },
  ]);
}

function readOld(): Change[] | null {
  try {
    const raw = localStorage.getItem('pinboard.local.v1') ?? localStorage.getItem('pinboard.cache.v1');
    if (!raw) return null;
    const d = JSON.parse(raw) as Record<string, Record<string, unknown>[]> & { profile?: Record<string, unknown> };
    const out: Change[] = [];
    for (const t of ['folders', 'notes', 'reminders', 'lists', 'dates'] as const) for (const r of d[t] ?? []) {
      const { id, user_id: _u, notified_at: _n, early_notified_at: _e, legacy_id: _l, ...patch } = r;
      if (t === 'notes') {
        if (patch.locked && !patch.cipher) continue; // only its title was kept here
        if (!patch.content && !patch.locked) patch.content = textToDoc(String(patch.plain ?? patch.title ?? ''));
        patch.created_at ??= patch.updated_at ?? now();
      }
      out.push({ t, id: String(id), whole: true, patch: { created_at: now(), ...patch } });
    }
    if (!out.length) return null;
    const p = d.profile;
    if (p) out.push({ t: 'profile', id: 'me', whole: true, patch: { display_name: p.display_name ?? null, timezone: p.timezone ?? guessTimezone(), settings: p.settings ?? {} } });
    return out;
  } catch { return null; }
}

// ── Account ──

/** Unsent changes on this device belong to a different account than the one signing in. */
export const clashes = (u: User) => !!owner && owner !== u.id && pending.size > 0;

export async function signIn(s: Session) {
  if (owner && owner !== s.user.id) await clearDevice();
  setSession(s);
  set({ session: s, expired: false, syncError: null, firstSync: !cursor });
  start();
  await sync();
}

async function clearDevice() {
  clearTimeout(timer);
  await idb.wipe();
  owner = null; cursor = 0; refill = true; revs.clear(); pending = new Map(); inflight = new Map(); again = false;
  forgetKey();
  void import('./native').then((m) => m.bio.clear());
  asked = 0;
  try { localStorage.removeItem('pinboard.asks'); localStorage.removeItem('pinboard.recent'); } catch { /* ignore */ }
  set({ ...blank(), invites: [], sent: [], lastSync: null, syncError: null, waiting: 0 });
  seed();
}

export async function signOut() {
  const { disablePush } = await import('./notify');
  await disablePush().catch(() => undefined);
  setSession(null);
  if (running) await running;
  await clearDevice();
  try { localStorage.removeItem('pinboard.started'); } catch { /* ignore */ }
  set({ session: null, expired: false, started: false });
  bc?.postMessage('signout');
  go('welcome', { replace: true });
}

/** Keeps this device's copy but stops belonging to an account. */
export async function continueWithoutAccount() {
  setSession(null);
  owner = null; cursor = 0; refill = true; pending = new Map(); revs.clear();
  await idb.tx(['ops', 'meta', 'rows'], 'readwrite', (o) => {
    o('ops').clear(); o('meta').clear();
    const c = o('rows').openCursor();
    c.onsuccess = () => { if (c.result) { c.result.update({ ...c.result.value, rev: 0 }); c.result.continue(); } };
  });
  count();
  set({ session: null, expired: false, syncError: null });
  start();
}

export type Me = { user: User; storage: { used: Partial<Record<'scan' | 'image' | 'audio' | 'file', number>>; limit: number }; token?: string };
export async function me() {
  try {
    const m = await api<Me>('/api/me');
    const s = getSession();
    if (s) { const next = { token: m.token ?? s.token, user: m.user }; setSession(next); set({ session: next }); }
    return m;
  } catch { return null; }
}

// ── Profile ──

export const saveProfile = (patch: Partial<Profile>) => write([{ t: 'profile', id: 'me', patch }]);
export const saveSettings = (patch: Partial<ProfileSettings>) => saveProfile({ settings: { ...state().profile.settings, ...patch } });
export const tzNow = () => state().profile.timezone || guessTimezone();

// ── Notes ──

export function createNote(init: Partial<Note> = {}): Note {
  const { route } = state();
  const at = now();
  const inFolder = route.path[0] === 'board' && route.path[1] === 'folder' ? route.path[2] : null;
  const row: Note = {
    folder_id: inFolder, title: '', content: null, plain: '', color: null, labels: [], pinned: false, archived: false,
    trashed_at: null, locked: false, cipher: null, files: [], paper: 'plain', preview: null, created_at: at, updated_at: at, ...init, id: init.id ?? crypto.randomUUID(),
  };
  const { id, ...patch } = row;
  write([{ t: 'notes', id, patch, whole: true }]);
  return row;
}
/** `quiet` keeps the "edited" time, for pinning, colours and moving. */
export const saveNote = (id: string, patch: Partial<Note>, quiet = false) => write([{ t: 'notes', id, patch: quiet ? patch : { ...patch, updated_at: now() } }]);

export function trashNotes(ids: string[]) {
  const before = state().notes.filter((n) => ids.includes(n.id));
  if (!before.length) return;
  write(before.map((n) => ({ t: 'notes', id: n.id, patch: { trashed_at: now(), pinned: false } })));
  toast(ids.length === 1 ? 'Moved to Recently Deleted.' : `${plural(ids.length, 'note')} moved to Recently Deleted.`, { label: 'Undo', run: () => write(before.map((n) => ({ t: 'notes', id: n.id, patch: { trashed_at: null, pinned: n.pinned } }))) });
}
export const restoreNotes = (ids: string[]) => write(ids.map((id) => ({ t: 'notes', id, patch: { trashed_at: null } })));
export function purgeNote(id: string) {
  const n = state().notes.find((x) => x.id === id);
  if (!n) return;
  write([{ t: 'notes', id, patch: null }]);
  void removeFiles(n.files ?? []);
}

export function createFolder(name: string): Folder {
  const id = crypto.randomUUID();
  const patch = { name: name.trim().slice(0, 60), parent_id: null, sort: state().folders.length, created_at: now() };
  write([{ t: 'folders', id, patch, whole: true }]);
  return { id, ...patch };
}
export const renameFolder = (id: string, name: string) => write([{ t: 'folders', id, patch: { name } }]);
/** Its notes stay on the Board. */
export function deleteFolder(id: string) {
  write([...state().notes.filter((n) => n.folder_id === id).map((n): Change => ({ t: 'notes', id: n.id, patch: { folder_id: null } })), { t: 'folders', id, patch: null }]);
}

// ── Reminders ──

export function createReminder(init: Partial<Reminder>): Reminder {
  const { route, lists } = state();
  const at = now();
  const here = route.path[0] === 'reminders' && route.path[1] === 'list' ? route.path[2] : null;
  const row: Reminder = {
    list_id: here ?? sorted(lists)[0]?.id ?? null, note_id: null, parent_id: null, title: '', notes: null, due_at: null, all_day: false, repeat: null,
    early_minutes: 0, priority: 0, flagged: false, tags: [], url: null, completed_at: null, source: 'app', sort: 0, created_at: at, updated_at: at, ...init, id: init.id ?? crypto.randomUUID(),
  };
  const { id, ...patch } = row;
  write([{ t: 'reminders', id, patch, whole: true }]);
  return row;
}
export const saveReminder = (id: string, patch: Partial<Reminder>) => write([
  { t: 'reminders', id, patch: { ...patch, updated_at: now() } },
  // Subtasks go to the new list with their reminder.
  ...('list_id' in patch ? state().reminders.filter((r) => r.parent_id === id).map((r): Change => ({ t: 'reminders', id: r.id, patch: { list_id: patch.list_id } })) : []),
]);
export const todayYmd = () => ymdOf(localParts(new Date(), tzNow()));
/** Ticks or unticks a habit for a day. */
export function toggleHabit(id: string, day = todayYmd()) {
  const h = state().reminders.find((x) => x.id === id);
  if (h) saveReminder(id, tick(h, todayYmd(), tzNow(), day));
}

export function toggleReminder(id: string, quiet = false) {
  const r = state().reminders.find((x) => x.id === id);
  if (!r) return;
  if (r.habit) { if (!quiet || !r.log?.includes(todayYmd())) toggleHabit(id); return; }
  const at = now();
  if (r.completed_at) { saveReminder(id, { completed_at: null }); return; }
  const next = r.repeat && r.due_at ? nextDue(r.due_at, r.repeat, tzNow()) : null;
  if (!next) {
    saveReminder(id, { completed_at: at });
    if (!quiet) toast(r.parent_id ? 'Done.' : `Done. ${r.title}`, { label: 'Undo', run: () => saveReminder(id, { completed_at: null }) });
    return;
  }
  // A repeating reminder moves on; a ticked copy stays in Done, so today's progress counts it.
  const copy = crypto.randomUUID();
  const { id: _id, ...rest } = r;
  const kids = state().reminders.filter((x) => x.parent_id === id && x.completed_at);
  write([
    { t: 'reminders', id, patch: { due_at: next.toISOString(), updated_at: at } },
    ...kids.map((k): Change => ({ t: 'reminders', id: k.id, patch: { completed_at: null } })),
    ...(r.repeat!.freq === 'hourly' ? [] : [{ t: 'reminders' as const, id: copy, whole: true, patch: { ...rest, repeat: null, early_minutes: 0, completed_at: at, created_at: at, updated_at: at } }]),
  ]);
  if (!quiet) toast(`Done. Next one ${fmtWhen(next, r.all_day)}.`, { label: 'Undo', run: () => write([
    { t: 'reminders', id, patch: { due_at: r.due_at, updated_at: now() } },
    ...kids.map((k): Change => ({ t: 'reminders', id: k.id, patch: { completed_at: k.completed_at } })),
    ...(r.repeat!.freq === 'hourly' ? [] : [{ t: 'reminders' as const, id: copy, patch: null }]),
  ]) });
}
/** A goal keeps what a finished reminder added to it, also when that reminder is deleted. */
function keepCounts(gone: Reminder[], way: 1 | -1): Change[] {
  return state().goals.flatMap((g): Change[] => { const n = gone.filter((r) => r.goal_id === g.id && r.completed_at && !r.parent_id).length; return n ? [{ t: 'goals', id: g.id, patch: { done: g.done + way * n * (g.step || 1) } }] : []; });
}
export function clearDone() {
  const all = state().reminders, gone = all.filter((r) => r.completed_at && !r.parent_id);
  write([...gone.flatMap((r) => [r, ...all.filter((k) => k.parent_id === r.id)]).map((r): Change => ({ t: 'reminders', id: r.id, patch: null })), ...keepCounts(gone, 1)]);
}
export function deleteReminder(id: string) {
  const gone = state().reminders.filter((r) => r.id === id || r.parent_id === id);
  if (!gone.length) return;
  write([...gone.map((r): Change => ({ t: 'reminders', id: r.id, patch: null })), ...keepCounts(gone, 1)]);
  toast('Reminder deleted.', { label: 'Undo', run: () => write([...gone.map(({ id: gid, ...patch }): Change => ({ t: 'reminders', id: gid, patch, whole: true })), ...keepCounts(gone, -1)]) });
}
export const snooze = (id: string, minutes = state().profile.settings.snoozeMinutes ?? 60) => saveReminder(id, { due_at: new Date(Date.now() + minutes * 60e3).toISOString(), all_day: false });

export function createList(name: string, color = 'blue'): ReminderList {
  const id = crypto.randomUUID();
  const patch = { name: name.trim().slice(0, 60), color, sort: state().lists.length, created_at: now() };
  write([{ t: 'lists', id, patch, whole: true }]);
  return { id, ...patch };
}
export const saveList = (id: string, patch: Partial<ReminderList>) => write([{ t: 'lists', id, patch }]);
export function deleteList(id: string) {
  const list = state().lists.find((l) => l.id === id);
  const rems = state().reminders.filter((r) => r.list_id === id);
  if (!list) return;
  write([...rems.map((r): Change => ({ t: 'reminders', id: r.id, patch: null })), { t: 'lists', id, patch: null }, ...keepCounts(rems, 1)]);
  const { id: _id, shared: _s, ...l } = list;
  toast(`${list.name} deleted.`, { label: 'Undo', run: () => write([{ t: 'lists', id, patch: l, whole: true }, ...rems.map(({ id: rid, ...patch }): Change => ({ t: 'reminders', id: rid, patch, whole: true })), ...keepCounts(rems, -1)]) });
}

// ── Dates ──

export function createDate(init: Partial<KeepDate>): KeepDate {
  const row: KeepDate = { title: '', type: 'other', date: '2000-01-01', yearly: true, know_year: false, notes: null, alerts: null, created_at: now(), ...init, id: init.id ?? crypto.randomUUID() };
  const { id, ...patch } = row;
  write([{ t: 'dates', id, patch, whole: true }]);
  return row;
}
export const saveDate = (id: string, patch: Partial<KeepDate>) => write([{ t: 'dates', id, patch }]);
export function deleteDate(id: string) {
  const d = state().dates.find((x) => x.id === id);
  if (!d) return;
  const { id: _id, ...patch } = d;
  write([{ t: 'dates', id, patch: null }]);
  toast(`${d.title} deleted.`, { label: 'Undo', run: () => write([{ t: 'dates', id, patch, whole: true }]) });
}

// ── Money ──

type New<T> = Omit<T, 'id' | 'created_at'>;
export function addExpenses(list: Omit<New<Expense>, 'note' | 'source'>[]) {
  // One after another, so they keep their order within a day.
  const rows = list.map((x, i) => ({ id: crypto.randomUUID(), patch: { ...x, note: null, source: 'typed', created_at: new Date(Date.now() + i).toISOString() } }));
  write(rows.map((r) => ({ t: 'expenses', id: r.id, patch: r.patch, whole: true })));
  return () => write(rows.map((r) => ({ t: 'expenses', id: r.id, patch: null })));
}
export const saveExpense = (id: string, patch: Partial<New<Expense>>) => write([{ t: 'expenses', id, patch }]);
/** Removes rows of Money, with a way back. */
function drop(rows: { t: Table; id: string }[], text: string) {
  const back = rows.map(({ t, id }) => ({ t, id, patch: rowOf(t, id), whole: true })).filter((r) => r.patch);
  write(rows.map((r) => ({ ...r, patch: null })));
  toast(text, { label: 'Undo', run: () => write(back) });
}
export const deleteExpense = (x: Expense) => drop([{ t: 'expenses', id: x.id }], `${x.title || 'Expense'} removed.`);
export function addPerson(name: string, phone: string | null) {
  const id = crypto.randomUUID();
  write([{ t: 'people', id, patch: { name, phone, created_at: now() }, whole: true }]);
  return id;
}
export const savePerson = (id: string, patch: { name: string; phone: string | null }) => write([{ t: 'people', id, patch }]);
export const deletePerson = (p: Person) => drop([...state().entries.filter((e) => e.person_id === p.id).map((e) => ({ t: 'entries' as const, id: e.id })), { t: 'people', id: p.id }], `${p.name} removed.`);
export const addEntry = (e: New<Entry>) => write([{ t: 'entries', id: crypto.randomUUID(), patch: { ...e, created_at: now() }, whole: true }]);
export const saveEntry = (id: string, patch: Partial<New<Entry>>) => write([{ t: 'entries', id, patch }]);
export const deleteEntry = (e: Entry) => drop([{ t: 'entries', id: e.id }], 'Entry removed.');

// ── Goals ──

export function addGoal(g: New<Goal>) { const id = crypto.randomUUID(); write([{ t: 'goals', id, patch: { ...g, created_at: now() }, whole: true }]); return id; }
export const saveGoal = (id: string, patch: Partial<New<Goal>>) => write([{ t: 'goals', id, patch }]);
/** Sets where a goal is now. What linked reminders added stays part of it. */
export function setReached(g: Goal, total: number) { saveGoal(g.id, { done: g.done + Math.max(0, total) - reached(g, state().reminders) }); }
export const deleteGoal = (g: Goal) => drop([{ t: 'goals', id: g.id }], `${g.title} removed.`);

// ── Time ──

const holdAll = (but?: string): Change[] => state().times.filter((t) => t.running && t.id !== but).map((t) => ({ t: 'times', id: t.id, patch: { ms: spent(t), running: null, open: false } }));
/** One clock runs at a time. The same thing on the same day goes on where it stopped. */
export function startTimer(title: string, reminder_id: string | null = null) {
  const day = todayYmd(), same = state().times.find((t) => t.day === day && t.title.toLowerCase() === title.trim().toLowerCase());
  if (same?.running) return;
  const others = state().times.filter((t) => t.open && !t.running && t.id !== same?.id).map((t): Change => ({ t: 'times', id: t.id, patch: { open: false } }));
  write([...holdAll(same?.id), ...others, same ? { t: 'times', id: same.id, patch: { running: now(), open: true } } : { t: 'times', id: crypto.randomUUID(), whole: true, patch: { title: title.trim().slice(0, 200), reminder_id, day, ms: 0, running: now(), open: true, created_at: now() } }]);
}
export const pauseTimer = (t: TimeRow) => write([{ t: 'times', id: t.id, patch: t.running ? { ms: spent(t), running: null } : { running: now() } }]);
export const stopTimer = (t: TimeRow) => write([{ t: 'times', id: t.id, patch: { ms: spent(t), running: null, open: false } }]);
export const saveTime = (id: string, patch: Partial<New<TimeRow>>) => write([{ t: 'times', id, patch }]);
export const deleteTime = (t: TimeRow) => drop([{ t: 'times', id: t.id }], `${t.title} removed.`);

// ── Comments ──

export const addComment = (reminder_id: string, text: string) => write([{ t: 'comments', id: crypto.randomUUID(), whole: true, patch: { reminder_id, by: getSession()!.user.id, text: text.trim(), created_at: now() } }]);
export const deleteComment = (c: Comment) => drop([{ t: 'comments', id: c.id }], 'Comment removed.');

// ── Reading ──

export const sorted = <T extends { sort: number; created_at: string }>(rows: T[]) => [...rows].sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at));
export const liveNotes = (notes: Note[]) => notes.filter((n) => !n.trashed_at && !n.archived).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));

/** Names of what still waits to be sent, for the "Couldn't sync" screen. */
export function waitingNames(): string[] {
  const s = state();
  return [...pending.values()].map((o) => {
    const what = o.op === 'del' ? 'deleted' : o.patch?.created_at ? 'new' : 'edited';
    if (o.t === 'profile') return 'Settings · edited';
    if (o.t === 'entries') return `Khata · ${what}`;
    if (o.t === 'comments') return `A comment · ${what}`;
    const row = (s[o.t] as { id: string; title?: string; name?: string }[]).find((x) => x.id === o.id);
    return `${row?.title || row?.name || (o.op === 'del' ? 'An item' : 'Untitled')} · ${what}`;
  });
}
export const openCapture = (seed: Seed = null) => set({ capture: seed, search: false });
export const openSearch = () => set({ search: true, capture: false });
export function startNoteWith(tool: Tool) {
  const n = createNote();
  set({ capture: false, tool });
  go(`note/${n.id}`);
}
export function newNote() {
  const n = createNote();
  set({ capture: false });
  go(`note/${n.id}`);
}
export { set as setState };
