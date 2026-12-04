import { create } from 'zustand';
import type { Session, RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Folder, Note, Reminder, ReminderList, KeepDate, Profile, ProfileSettings, Doc } from '../../shared/types';
import { nextDue } from '../../shared/recur';
import { guessTimezone } from '../../shared/time';
import { isGuestMode, setGuestMode, local, localInsert, localUpdate, localDelete, localProfile, localContent, readLocal, hasLocalContent, retireLocal, type Table } from './local';

const NOTE_COLS = 'id,user_id,folder_id,title,plain,color,labels,pinned,archived,trashed_at,locked,paper,preview,created_at,updated_at';
const CACHE_KEY = 'pinboard.cache.v1';

export type NotesFilter = { type: 'all' | 'folder' | 'tag' | 'archive' | 'trash'; id?: string };
export type RemFilter = { type: 'today' | 'scheduled' | 'all' | 'flagged' | 'completed' | 'list'; id?: string };
export type DaysTab = 'upcoming' | 'ideas' | 'messages' | 'setup';

export type View =
  | { section: 'notes'; filter: NotesFilter }
  | { section: 'reminders'; filter: RemFilter }
  | { section: 'days' }
  | { section: 'settings' }
  | { section: 'control' };

export type InfoPage = 'about' | 'help' | 'faq' | 'privacy';

type Toast = { id: number; text: string; action?: { label: string; run: () => void } };

type State = {
  ready: boolean;
  session: Session | null;
  /** Using Pinboard without an account: data stays in this browser only. */
  guest: boolean;
  /** Signed-in user is the owner (OWNER_EMAIL on the server): shows the Control center. */
  owner: boolean;
  /** Info page shown over the app (About, Help, FAQ, Privacy). */
  info: InfoPage | null;
  profile: Profile | null;
  folders: Folder[];
  notes: Note[];
  contents: Record<string, Doc | null>;
  reminders: Reminder[];
  lists: ReminderList[];
  dates: KeepDate[];
  online: boolean;
  /** First load from the account is still running (the Board shows placeholders). */
  syncing: boolean;
  syncError: string | null;
  view: View;
  noteId: string | null;
  reminderId: string | null;
  /** mobile navigation depth */
  pane: 'nav' | 'list' | 'detail';
  daysTab: DaysTab;
  captureOpen: boolean;
  /** Text typed into the Board's Capture bar, or a request to start listening, handed to the Capture sheet. */
  captureSeed: { text?: string; voice?: boolean } | null;
  toasts: Toast[];
  /** Capture can open a new note straight into the scanner or drawing pad. */
  pendingTool: 'scan' | 'draw' | 'record' | null;
  /** Bumped by the Search tab to focus the Board search field. */
  searchFocus: number;
  /** Reminders just ticked stay visible for 2 seconds so a mis-tap can be undone. */
  doneHold: Record<string, true>;
};

type Actions = {
  init(): void;
  loadAll(): Promise<void>;
  startGuest(): void;
  leaveGuest(): void;
  showInfo(page: InfoPage | null): void;
  go(view: View): void;
  openNote(id: string | null): void;
  openReminder(id: string | null): void;
  setPane(p: State['pane']): void;
  setDaysTab(t: DaysTab): void;
  setCapture(open: boolean, seed?: { text?: string; voice?: boolean }): void;
  startNoteWith(tool: 'scan' | 'draw' | 'record'): Promise<void>;
  clearPendingTool(): void;
  focusSearch(): void;
  toast(text: string, action?: Toast['action']): void;
  dismissToast(id: number): void;

  updateProfile(patch: Partial<Profile>): Promise<void>;
  updateSettings(patch: Partial<ProfileSettings>): Promise<void>;

  createNote(init?: Partial<Note> & { content?: Doc }): Promise<Note | null>;
  loadContent(id: string): Promise<Doc | null>;
  saveNote(id: string, patch: Partial<Note>): Promise<void>;
  trashNote(id: string): Promise<void>;
  restoreNote(id: string): Promise<void>;
  purgeNote(id: string): Promise<void>;
  emptyTrash(): Promise<void>;

  createFolder(name: string): Promise<Folder | null>;
  renameFolder(id: string, name: string): Promise<void>;
  deleteFolder(id: string): Promise<void>;

  createReminder(init: Partial<Reminder>): Promise<Reminder | null>;
  saveReminder(id: string, patch: Partial<Reminder>): Promise<void>;
  toggleReminder(id: string): Promise<void>;
  deleteReminder(id: string): Promise<void>;
  createList(name: string, color?: string): Promise<ReminderList | null>;
  saveList(id: string, patch: Partial<ReminderList>): Promise<void>;
  deleteList(id: string): Promise<void>;

  createDate(init: Partial<KeepDate>): Promise<KeepDate | null>;
  saveDate(id: string, patch: Partial<KeepDate>): Promise<void>;
  deleteDate(id: string): Promise<void>;
};

let channel: RealtimeChannel | null = null;
let toastSeq = 0;

function readCache(): Partial<State> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { return {}; }
}
function writeCache(s: State) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      profile: s.profile, folders: s.folders, notes: s.notes, reminders: s.reminders, lists: s.lists, dates: s.dates,
    }));
  } catch { /* storage full or blocked: cache is only a convenience */ }
}

const upsert = <T extends { id: string }>(arr: T[], row: T) => {
  const i = arr.findIndex((x) => x.id === row.id);
  if (i === -1) return [row, ...arr];
  const next = arr.slice();
  next[i] = { ...arr[i], ...row };
  return next;
};
const remove = <T extends { id: string }>(arr: T[], id: string) => arr.filter((x) => x.id !== id);

const INFO = ['about', 'help', 'faq', 'privacy'] as const;
function infoFromPath(): InfoPage | null {
  const p = location.pathname.replace(/^\/+|\/+$/g, '');
  return (INFO as readonly string[]).includes(p) ? p as InfoPage : null;
}

const initialView = (): View => {
  const q = new URLSearchParams(location.search);
  if (q.get('view') === 'days') return { section: 'days' };
  if (q.get('reminder') || q.get('view') === 'reminders') return { section: 'reminders', filter: { type: 'today' } };
  return { section: 'notes', filter: { type: 'all' } };
};

export const useStore = create<State & Actions>((set, get) => {
  const uid = () => get().session?.user.id ?? '';
  const fail = (e: unknown, what: string) => {
    console.error(what, e);
    const msg = (e as { message?: string })?.message ?? String(e);
    get().toast(navigator.onLine ? `Couldn't finish ${what.toLowerCase()}: ${msg}` : `You're offline. ${what} needs a connection, try again when you're back online.`);
  };

  return {
    ready: false,
    session: null,
    guest: false,
    owner: false,
    info: infoFromPath(),
    profile: null,
    folders: [], notes: [], contents: {}, reminders: [], lists: [], dates: [],
    online: navigator.onLine,
    syncing: false,
    syncError: null,
    view: initialView(),
    noteId: null,
    reminderId: new URLSearchParams(location.search).get('reminder'),
    pane: 'list',
    daysTab: 'upcoming',
    captureOpen: false,
    captureSeed: null,
    toasts: [],
    pendingTool: null,
    searchFocus: 0,
    doneHold: {},

    init() {
      window.addEventListener('online', () => { set({ online: true }); if (!get().guest) get().loadAll(); });
      window.addEventListener('offline', () => set({ online: false }));
      window.addEventListener('popstate', () => set({ info: infoFromPath() }));
      supabase.auth.getSession().then(({ data }) => {
        set({ session: data.session, ...(data.session ? readCache() : {}) });
        if (data.session) get().loadAll();
        else if (isGuestMode()) get().startGuest();
        else set({ ready: true });
      });
      supabase.auth.onAuthStateChange((evt, session) => {
        const prev = get().session?.user.id;
        set({ session });
        if (evt === 'SIGNED_OUT') {
          channel?.unsubscribe(); channel = null;
          try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
          set({ profile: null, folders: [], notes: [], contents: {}, reminders: [], lists: [], dates: [], owner: false, guest: false, ready: true });
        } else if (session && session.user.id !== prev) {
          set({ guest: false });
          get().loadAll();
        }
      });
    },

    startGuest() {
      setGuestMode(true);
      const d = local();
      const contents: Record<string, Doc | null> = {};
      const notes = d.notes.map(({ content, ...meta }) => { contents[meta.id] = content; return { ...meta, content: null } as Note; });
      set({ guest: true, ready: true, profile: d.profile, folders: d.folders, notes, contents, reminders: d.reminders, lists: d.lists, dates: d.dates, syncError: null });
    },
    leaveGuest() {
      setGuestMode(false);
      set({ guest: false, profile: null, folders: [], notes: [], contents: {}, reminders: [], lists: [], dates: [] });
    },
    showInfo(page) {
      const path = page ? `/${page}` : '/';
      if (location.pathname !== path) history.pushState(null, '', path);
      set({ info: page });
      document.querySelector('.info-scroll, .column-scroll')?.scrollTo(0, 0);
    },

    async loadAll() {
      const id = uid();
      if (!id) return;
      set({ syncing: true });
      try {
        const [p, f, n, r, l, d] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
          supabase.from('folders').select('*').order('sort'),
          supabase.from('notes').select(NOTE_COLS).order('updated_at', { ascending: false }),
          supabase.from('reminders').select('*').order('sort').order('created_at'),
          supabase.from('reminder_lists').select('*').order('sort'),
          supabase.from('dates').select('*').order('date'),
        ]);
        const err = [p, f, n, r, l, d].find((x) => x.error)?.error;
        if (err) throw err;
        let profile = p.data as Profile | null;
        const tz = guessTimezone();
        if (!profile) {
          const ins = await supabase.from('profiles').upsert({ id, timezone: tz, display_name: get().session?.user.user_metadata?.full_name ?? null }).select('*').single();
          profile = ins.data as Profile;
        } else if (profile.timezone === 'UTC' && tz !== 'UTC') {
          // First load on a real device: adopt its timezone so "tomorrow 9am" means local 9am.
          await supabase.from('profiles').update({ timezone: tz }).eq('id', id);
          profile = { ...profile, timezone: tz };
        }
        set({
          profile: { ...profile, settings: profile?.settings ?? {} } as Profile,
          folders: f.data ?? [], notes: (n.data ?? []) as Note[], reminders: r.data ?? [], lists: l.data ?? [], dates: d.data ?? [],
          ready: true, syncError: null, syncing: false,
        });
        writeCache(get());
        subscribe(id);
        checkOwner();
        if (hasLocalContent()) await backupGuestData();
      } catch (e) {
        console.error('load', e);
        set({ ready: true, syncing: false, syncError: (e as Error).message ?? 'Could not reach the server.' });
      }
    },

    go(view) {
      // Coming into Dates from another section starts on Upcoming.
      const daysTab = view.section === 'days' && get().view.section === 'days' ? get().daysTab : 'upcoming';
      set({ view, daysTab, pane: 'list', noteId: view.section === 'notes' ? get().noteId : null });
    },
    openNote(id) { set({ noteId: id, pane: id ? 'detail' : 'list' }); },
    openReminder(id) { set({ reminderId: id }); },
    setPane(pane) { set({ pane }); },
    setDaysTab(daysTab) { set({ daysTab }); },
    setCapture(captureOpen, seed) { set({ captureOpen, captureSeed: captureOpen ? seed ?? null : null }); },
    async startNoteWith(tool) {
      set({ captureOpen: false, view: { section: 'notes', filter: { type: 'all' } } });
      const n = await get().createNote({ folder_id: get().folders[0]?.id ?? null });
      if (n) set({ pendingTool: tool, noteId: n.id, pane: 'detail' });
    },
    clearPendingTool() { set({ pendingTool: null }); },
    focusSearch() { set({ view: { section: 'notes', filter: { type: 'all' } }, noteId: null, pane: 'list', searchFocus: get().searchFocus + 1 }); },
    toast(text, action) {
      const id = ++toastSeq;
      set({ toasts: [...get().toasts, { id, text, action }] });
      setTimeout(() => get().dismissToast(id), action ? 6000 : 3500);
    },
    dismissToast(id) { set({ toasts: get().toasts.filter((t) => t.id !== id) }); },

    async updateProfile(patch) {
      const p = get().profile;
      if (!p) return;
      set({ profile: { ...p, ...patch } });
      try {
        if (get().guest) localProfile(patch);
        else { const { error } = await supabase.from('profiles').update(patch).eq('id', p.id); if (error) throw error; }
      } catch (error) { set({ profile: p }); fail(error, 'Saving settings'); throw error; }
      writeCache(get());
    },
    async updateSettings(patch) {
      const p = get().profile;
      if (!p) return;
      await get().updateProfile({ settings: { ...p.settings, ...patch } });
    },

    // ── Notes ─────────────────────────────────────────────────────────
    async createNote(init = {}) {
      const { view, folders } = get();
      const folder_id = init.folder_id !== undefined ? init.folder_id
        : view.section === 'notes' && view.filter.type === 'folder' ? view.filter.id! : folders[0]?.id ?? null;
      const labels = view.section === 'notes' && view.filter.type === 'tag' ? [view.filter.id!] : [];
      const row = { user_id: uid(), folder_id, title: '', plain: '', labels, ...init, content: init.content ?? null };
      try {
        const data = await ins<Note>('notes', row);
        const { content, ...meta } = data;
        set({ notes: upsert(get().notes, { ...meta, content: null } as Note), contents: { ...get().contents, [data.id]: content } });
        return data;
      } catch (error) { fail(error, 'Creating the note'); return null; }
    },
    async loadContent(id) {
      if (id in get().contents) return get().contents[id];
      if (get().guest) { const c = localContent(id); set({ contents: { ...get().contents, [id]: c } }); return c; }
      const { data, error } = await supabase.from('notes').select('content,cipher').eq('id', id).single();
      if (error) { fail(error, 'Opening the note'); return null; }
      set({ contents: { ...get().contents, [id]: data.content } });
      return data.content as Doc | null;
    },
    async saveNote(id, patch) {
      const { content, ...meta } = patch;
      set({
        notes: upsert(get().notes, { id, ...meta, updated_at: new Date().toISOString() } as Note),
        ...(content !== undefined ? { contents: { ...get().contents, [id]: content } } : {}),
      });
      try { await upd('notes', id, patch); writeCache(get()); } catch (error) { fail(error, 'Saving the note'); }
      // A locked or deleted note must not stay findable by meaning: drop its search vector now.
      if (!get().guest && (patch.locked === true || patch.trashed_at)) void supabase.from('embeddings').delete().eq('kind', 'note').eq('item_id', id);
    },
    async trashNote(id) {
      await get().saveNote(id, { trashed_at: new Date().toISOString(), pinned: false });
      if (get().noteId === id) get().openNote(null);
      get().toast('Moved to Recently Deleted. You can restore it for 30 days.', { label: 'Undo', run: () => get().restoreNote(id) });
    },
    async restoreNote(id) { await get().saveNote(id, { trashed_at: null }); },
    async purgeNote(id) {
      set({ notes: remove(get().notes, id) });
      if (get().noteId === id) get().openNote(null);
      try {
        if (!get().guest) {
          const { data: files } = await supabase.from('attachments').select('path').eq('note_id', id);
          if (files?.length) await supabase.storage.from('attachments').remove(files.map((f) => f.path));
        }
        await del('notes', id);
        if (!get().guest) await supabase.from('embeddings').delete().eq('kind', 'note').eq('item_id', id);
      } catch (error) { fail(error, 'Deleting the note'); }
    },
    async emptyTrash() {
      for (const n of get().notes.filter((x) => x.trashed_at)) await get().purgeNote(n.id);
    },

    async createFolder(name) {
      try { const data = await ins<Folder>('folders', { user_id: uid(), name, sort: get().folders.length }); set({ folders: [...get().folders, data] }); return data; }
      catch (error) { fail(error, 'Creating the folder'); return null; }
    },
    async renameFolder(id, name) {
      set({ folders: get().folders.map((f) => (f.id === id ? { ...f, name } : f)) });
      try { await upd('folders', id, { name }); } catch (error) { fail(error, 'Renaming the folder'); }
    },
    async deleteFolder(id) {
      // Notes keep living on the Board (folder_id set null).
      set({ folders: remove(get().folders, id), notes: get().notes.map((n) => (n.folder_id === id ? { ...n, folder_id: null } : n)) });
      try {
        if (get().guest) for (const n of local().notes.filter((x) => x.folder_id === id)) localUpdate('notes', n.id, { folder_id: null });
        await del('folders', id);
      } catch (error) { fail(error, 'Deleting the folder'); }
      get().go({ section: 'notes', filter: { type: 'all' } });
    },

    // ── Reminders ─────────────────────────────────────────────────────
    async createReminder(init) {
      const { view, lists } = get();
      const list_id = init.list_id !== undefined ? init.list_id
        : view.section === 'reminders' && view.filter.type === 'list' ? view.filter.id! : lists[0]?.id ?? null;
      const flagged = init.flagged ?? (view.section === 'reminders' && view.filter.type === 'flagged');
      try {
        const data = await ins<Reminder>('reminders', { user_id: uid(), list_id, flagged, ...init });
        set({ reminders: [...remove(get().reminders, data.id), data] });
        writeCache(get());
        return data;
      } catch (error) { fail(error, 'Adding the reminder'); return null; }
    },
    async saveReminder(id, patch) {
      const before = get().reminders.find((r) => r.id === id);
      // Changing the time re-arms the notification.
      if (patch.due_at !== undefined && before && patch.due_at !== before.due_at) { patch.notified_at = null; patch.early_notified_at = null; }
      set({ reminders: get().reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
      try { await upd('reminders', id, patch); writeCache(get()); }
      catch (error) { if (before) set({ reminders: upsert(get().reminders, before) }); fail(error, 'Saving the reminder'); }
    },
    async toggleReminder(id) {
      const r = get().reminders.find((x) => x.id === id);
      if (!r) return;
      if (r.completed_at) return get().saveReminder(id, { completed_at: null });
      if (r.repeat && r.due_at) {
        const next = nextDue(r.due_at, r.repeat, get().profile?.timezone ?? guessTimezone());
        if (next) {
          await get().saveReminder(id, { due_at: next.toISOString() });
          get().toast(`Done. Next one ${next.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`);
          return;
        }
      }
      set({ doneHold: { ...get().doneHold, [id]: true } });
      setTimeout(() => { const { [id]: _gone, ...rest } = get().doneHold; set({ doneHold: rest }); }, 2000);
      await get().saveReminder(id, { completed_at: new Date().toISOString() });
      get().toast(`Done. ${r.title}`, { label: 'Undo', run: () => get().saveReminder(id, { completed_at: null }) });
    },
    async deleteReminder(id) {
      const before = get().reminders;
      set({ reminders: before.filter((r) => r.id !== id && r.parent_id !== id), reminderId: get().reminderId === id ? null : get().reminderId });
      try {
        if (get().guest) localDelete('reminders', (x) => x.parent_id === id);
        await del('reminders', id);
      } catch (error) { set({ reminders: before }); fail(error, 'Deleting the reminder'); }
    },
    async createList(name, color = 'blue') {
      try { const data = await ins<ReminderList>('reminder_lists', { user_id: uid(), name, color, sort: get().lists.length }); set({ lists: [...get().lists, data] }); return data; }
      catch (error) { fail(error, 'Creating the list'); return null; }
    },
    async saveList(id, patch) {
      set({ lists: get().lists.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
      try { await upd('reminder_lists', id, patch); } catch (error) { fail(error, 'Saving the list'); }
    },
    async deleteList(id) {
      set({ lists: remove(get().lists, id), reminders: get().reminders.filter((r) => r.list_id !== id) });
      try {
        if (get().guest) localDelete('reminders', (x) => x.list_id === id);
        else await supabase.from('reminders').delete().eq('list_id', id);
        await del('reminder_lists', id);
      } catch (error) { fail(error, 'Deleting the list'); }
      get().go({ section: 'reminders', filter: { type: 'today' } });
    },

    // ── Dates ─────────────────────────────────────────────────────────
    async createDate(init) {
      try { const data = await ins<KeepDate>('dates', { user_id: uid(), ...init }); set({ dates: [...get().dates, data] }); return data; }
      catch (error) { fail(error, 'Adding the date'); return null; }
    },
    async saveDate(id, patch) {
      set({ dates: get().dates.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
      try { await upd('dates', id, patch); } catch (error) { fail(error, 'Saving the date'); }
    },
    async deleteDate(id) {
      set({ dates: remove(get().dates, id) });
      try { await del('dates', id); } catch (error) { fail(error, 'Deleting the date'); }
    },
  };

  // ── Storage: the account (Supabase) or, in guest mode, this browser ──
  async function ins<T>(table: Table, row: Record<string, unknown>): Promise<T> {
    if (get().guest) return localInsert<T>(table, row);
    const { data, error } = await supabase.from(table).insert(row).select('*').single();
    if (error) throw error;
    return data as T;
  }
  async function upd(table: Table, id: string, patch: Record<string, unknown>) {
    if (get().guest) return localUpdate(table, id, patch);
    const { error } = await supabase.from(table).update(patch).eq('id', id);
    if (error) throw error;
  }
  async function del(table: Table, id: string) {
    if (get().guest) return localDelete(table, (x) => x.id === id);
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
  }

  /** Asks the server whether this account is the owner, for the Control center. */
  async function checkOwner() {
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch('/api/me', { headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` } });
      if (res.ok) set({ owner: !!(await res.json()).owner });
    } catch { /* offline or functions not running: no owner tools */ }
  }

  /**
   * Automatic backup: everything made without an account is uploaded the first time the
   * person signs in. Row ids are kept, so links between notes, lists and reminders survive.
   */
  async function backupGuestData() {
    const d = readLocal();
    if (!d || !hasLocalContent(d)) return;
    const user = uid();
    const own = <T extends object>(rows: T[]) => rows.map((r) => ({ ...r, user_id: user }));
    try {
      const lists = get().lists;
      const listMap = new Map<string, string>();
      for (const l of d.lists) {
        const same = lists.find((x) => x.name.toLowerCase() === l.name.toLowerCase());
        if (same) listMap.set(l.id, same.id);
      }
      const newLists = d.lists.filter((l) => !listMap.has(l.id));
      const folders = get().folders;
      const folderMap = new Map<string, string>();
      for (const f of d.folders) { const same = folders.find((x) => x.name.toLowerCase() === f.name.toLowerCase()); if (same) folderMap.set(f.id, same.id); }
      const newFolders = d.folders.filter((f) => !folderMap.has(f.id));
      const step = async (table: string, rows: object[]) => { if (rows.length) { const { error } = await supabase.from(table).upsert(rows); if (error) throw error; } };
      await step('reminder_lists', own(newLists));
      await step('folders', own(newFolders));
      await step('notes', own(d.notes.map((n) => ({ ...n, folder_id: n.folder_id ? folderMap.get(n.folder_id) ?? n.folder_id : null }))));
      const rems = own(d.reminders.map((r) => ({ ...r, list_id: r.list_id ? listMap.get(r.list_id) ?? r.list_id : null })));
      await step('reminders', rems.filter((r) => !r.parent_id));
      await step('reminders', rems.filter((r) => r.parent_id));
      await step('dates', own(d.dates));
      const settings = d.profile.settings ?? {};
      if (Object.keys(settings).length) await get().updateSettings({ ...settings, ...(get().profile?.settings ?? {}) });
      retireLocal();
      setGuestMode(false);
      const n = d.notes.length + d.reminders.length + d.dates.length;
      get().toast(`Backed up ${n} ${n === 1 ? 'item' : 'items'} from this browser to your account.`);
      await get().loadAll();
    } catch (e) {
      console.error('guest backup', e);
      get().toast(`Couldn't back up the notes made before you signed in. They are still in this browser. ${(e as Error).message ?? ''}`);
    }
  }

  function subscribe(userId: string) {
    if (channel) return;
    const filter = `user_id=eq.${userId}`;
    const on = <T extends { id: string }>(table: string, key: 'folders' | 'reminders' | 'lists' | 'dates') =>
      (p: { eventType: string; new: T; old: Partial<T> }) => {
        const arr = get()[key] as unknown as T[];
        set({ [key]: p.eventType === 'DELETE' ? remove(arr, p.old.id!) : upsert(arr, p.new) } as Partial<State>);
        void table;
      };
    channel = supabase.channel(`user-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter }, (p) => {
        if (p.eventType === 'DELETE') { set({ notes: remove(get().notes, (p.old as Note).id) }); return; }
        const { content, cipher: _c, ...meta } = p.new as Note;
        set({ notes: upsert(get().notes, meta as Note), ...(content !== undefined ? { contents: { ...get().contents, [meta.id]: content } } : {}) });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders', filter }, on<Reminder>('reminders', 'reminders') as never)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminder_lists', filter }, on<ReminderList>('reminder_lists', 'lists') as never)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'folders', filter }, on<Folder>('folders', 'folders') as never)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dates', filter }, on<KeepDate>('dates', 'dates') as never)
      .subscribe();
  }
});
