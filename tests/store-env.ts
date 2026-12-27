// Runs the real src/lib/store.ts in Node, with small stand-ins for browser storage and the server.
// Not a test itself: `npm test` only picks up *.test.ts.
import { registerHooks } from 'node:module';
import type { OpRec, RowRec } from '../src/lib/idb.ts';
import type { Change, SyncRow } from '../shared/types.ts';

export type Store = typeof import('../src/lib/store.ts');
type Data = Record<string, unknown>;

// The app leaves out ".ts" in imports. `?tab=N` gives every opened tab its own copy of the app's files.
registerHooks({
  resolve(spec, ctx, next) {
    const own = spec.startsWith('.') && !ctx.parentURL?.includes('/node_modules/');
    let r;
    try { r = next(spec, ctx); } catch (e) { if (!own) throw e; r = next(`${spec}.ts`, ctx); }
    const tab = /\?tab=\d+$/.exec(ctx.parentURL ?? '');
    return own && tab && !r.url.includes('?') ? { ...r, url: r.url + tab[0] } : r;
  },
});

// ── Browser storage ──

class Req { result: unknown; onsuccess: (() => void) | null = null; onerror: (() => void) | null = null; }
type Table = { key: string | string[] | null; rows: Map<string, { key: unknown; value: unknown }> };
/** What is saved on one device. It outlives the tabs that use it. */
export class Disk {
  tables = new Map<string, Table>();
  local = new Map<string, string>();
  private last: Promise<void> = Promise.resolve();

  open() {
    const r = new Req() as Req & { onupgradeneeded?: () => void };
    r.result = {
      createObjectStore: (n: string, o?: { keyPath: string | string[] }) => this.tables.set(n, { key: o?.keyPath ?? null, rows: new Map() }),
      transaction: (names: string[], _mode: string) => this.tx(names),
    };
    const isNew = !this.tables.size;
    queueMicrotask(() => { if (isNew) r.onupgradeneeded?.(); r.onsuccess?.(); });
    return r;
  }
  /** One at a time, in the order they were started. */
  private tx(names: string[]) {
    const todo: (() => void)[] = [];
    const t = { oncomplete: null as (() => void) | null, objectStore: (n: string) => { if (!names.includes(n)) throw new Error(`${n} is not in this transaction`); return this.store(this.tables.get(n)!, todo); } };
    this.last = this.last.then(async () => {
      await null;
      for (let f; (f = todo.shift());) { f(); await null; }
      t.oncomplete?.();
    });
    return t;
  }
  private store(t: Table, todo: (() => void)[]) {
    const ask = (fn: () => unknown) => { const r = new Req(); todo.push(() => { r.result = fn(); r.onsuccess?.(); }); return r; };
    const id = (k: unknown) => JSON.stringify(k);
    const sorted = () => [...t.rows.values()].sort((a, b) => (id(a.key) < id(b.key) ? -1 : 1));
    return {
      put: (v: unknown, k?: unknown) => { const copy = structuredClone(v); return ask(() => { const key = t.key === null ? k : Array.isArray(t.key) ? t.key.map((p) => (copy as Data)[p]) : (copy as Data)[t.key]; t.rows.set(id(key), { key, value: copy }); }); },
      delete: (k: unknown) => ask(() => { t.rows.delete(id(k)); }),
      clear: () => ask(() => { t.rows.clear(); }),
      get: (k: unknown) => ask(() => structuredClone(t.rows.get(id(k))?.value)),
      getAll: () => ask(() => sorted().map((x) => structuredClone(x.value))),
      getAllKeys: () => ask(() => sorted().map((x) => x.key)),
    };
  }
  private values = <T>(n: string) => [...this.tables.get(n)!.rows.values()].map((x) => x.value as T);
  get ops() { return this.values<OpRec>('ops'); }
  get rows() { return this.values<RowRec>('rows'); }
}

// ── The server: the same rules as server/functions/sync.ts, in memory ──

export class Server {
  online = true;
  /** Every change that arrived, in order. */
  got: Change[] = [];
  private rev = 0;
  private rows = new Map<string, SyncRow>();
  /** Runs once, just before the next request is answered. */
  before: (() => void) | null = null;

  /** Saves changes as if another device had sent them. */
  save(changes: Change[]) {
    for (const c of changes) {
      const k = `${c.t}:${c.id}`, cur = this.rows.get(k);
      if (c.op === 'del') { this.rows.set(k, { t: c.t, id: c.id, rev: ++this.rev, deleted: true }); continue; }
      const whole = 'created_at' in c.patch! || c.t === 'profile';
      if (!whole && (!cur || cur.deleted)) continue;
      this.rows.set(k, { t: c.t, id: c.id, rev: ++this.rev, data: structuredClone({ ...cur?.data, ...c.patch }) });
    }
  }
  data(t: Change['t'], id: string) { return this.rows.get(`${t}:${id}`)?.data ?? null; }
  all(t: Change['t']) { return [...this.rows.values()].filter((r) => r.t === t && !r.deleted).map((r) => r.data!); }

  fetch = async (url: string, init: RequestInit = {}) => {
    if (!this.online) throw new TypeError('fetch failed');
    if (url !== '/api/sync') return Response.json({ error: 'Not here' }, { status: 404 });
    this.before?.(); this.before = null;
    const { since, changes } = JSON.parse(String(init.body)) as { since: number; changes: Change[] };
    this.got.push(...changes);
    this.save(changes);
    return Response.json({ rows: [...this.rows.values()].filter((r) => r.rev > since).sort((a, b) => a.rev - b.rev), cursor: Math.max(since, this.rev), more: false });
  };
}

// ── Opening the app ──

export const session = { token: 't', user: { id: 'u1', email: 'a@example.com', name: 'Ali', owner: false } };
export const wait = setTimeout;
/** Long enough for everything already started to reach the disk. */
export const settle = () => new Promise<void>((r) => { wait(r, 5); });

const put = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
put('window', {});
put('IDBRequest', Req);
put('__APP_VERSION__', 'test');
put('addEventListener', () => {});
put('document', { addEventListener() {}, visibilityState: 'visible' });
put('location', { hash: '', origin: 'http://localhost' });
put('history', { state: null, replaceState() {}, pushState() {} });
put('matchMedia', () => ({ matches: false }));
put('navigator', { onLine: true, userAgent: 'test' });
// Nothing syncs by itself, so every test says when.
put('setTimeout', () => 0);
put('setInterval', () => 0);

let tabs = 0;
/** Opens the app in a new tab on this device. `tab` sets the random id the tab gives itself. */
export async function open(disk: Disk, server: Server, opts: { signedIn?: boolean; tab?: string } = {}): Promise<Store> {
  if (opts.signedIn) disk.local.set('pinboard.session', JSON.stringify(session));
  put('localStorage', { getItem: (k: string) => disk.local.get(k) ?? null, setItem: (k: string, v: string) => { disk.local.set(k, v); }, removeItem: (k: string) => { disk.local.delete(k); } });
  put('indexedDB', { open: () => disk.open() });
  put('fetch', server.fetch);
  if (opts.tab) crypto.randomUUID = () => opts.tab as ReturnType<typeof crypto.randomUUID>;
  let s: Store;
  try { s = await import(`../src/lib/store.ts?tab=${++tabs}`); } finally { if (opts.tab) delete (crypto as { randomUUID?: unknown }).randomUUID; }
  await s.boot();
  await s.sync();
  await settle();
  return s;
}
