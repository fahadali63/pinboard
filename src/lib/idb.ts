// Everything lives in IndexedDB on the device first. Syncing to an account is added on top.
import type { Table } from '../../shared/types';

export type RowRec = { k: string; t: Table; id: string; rev: number; data: Record<string, unknown> };
export type OpRec = {
  k: string; tab: string; t: Table; id: string; op: 'set' | 'del'; patch?: Record<string, unknown>;
  /** When it was made. Like `base`, it stays on this device, and changes saved by an older version have neither. */
  at?: number;
  /** For settings: what they were before the first unsent change. */
  base?: Record<string, unknown>;
};
export type FileRec = { id: string; blob: Blob; name: string; mime: string; kind: string; size: number };

const STORES = ['rows', 'ops', 'files', 'uploads', 'meta'] as const;
type Store = (typeof STORES)[number];

let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise((res, rej) => {
    const r = indexedDB.open('pinboard', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('rows', { keyPath: 'k' });
      r.result.createObjectStore('ops', { keyPath: ['tab', 'k'] });
      r.result.createObjectStore('files', { keyPath: 'id' });
      r.result.createObjectStore('uploads');
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; res(r.result); };
    r.onerror = () => { opening = null; rej(r.error); };
  });
  return opening;
}

/** Runs `fn` in one transaction and resolves with its value once everything is on disk. */
export async function tx<T>(stores: Store[], mode: IDBTransactionMode, fn: (s: (n: Store) => IDBObjectStore) => T | IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(stores, mode);
    let out: T | IDBRequest<T>;
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onabort = () => rej(t.error ?? new Error('Storage was interrupted'));
    t.onerror = () => rej(t.error);
    out = fn((n) => t.objectStore(n));
  });
}

export const all = <T,>(s: Store) => tx<T[]>([s], 'readonly', (o) => o(s).getAll() as IDBRequest<T[]>);
export const get = <T,>(s: Store, k: IDBValidKey) => tx<T | undefined>([s], 'readonly', (o) => o(s).get(k) as IDBRequest<T | undefined>);
export const setMeta = (k: string, v: unknown) => tx(['meta'], 'readwrite', (o) => { o('meta').put(v, k); });
export const wipe = () => tx([...STORES], 'readwrite', (o) => { for (const s of STORES) o(s).clear(); });

/** Saves rows that came from the server, never replacing a newer revision written by another tab. `op` is an unsent change they altered. */
export const putServerRows = (rows: { rec: RowRec | null; k: string; rev: number }[], cursor: number, op?: OpRec) =>
  tx(['rows', 'meta', 'ops'], 'readwrite', (o) => {
    if (op) o('ops').put(op);
    const s = o('rows');
    for (const r of rows) {
      const g = s.get(r.k) as IDBRequest<RowRec | undefined>;
      g.onsuccess = () => {
        if (g.result && g.result.rev > r.rev) return;
        if (r.rec) s.put(r.rec); else s.delete(r.k);
      };
    }
    const m = o('meta').get('cursor') as IDBRequest<number | undefined>;
    m.onsuccess = () => { if ((m.result ?? 0) < cursor) o('meta').put(cursor, 'cursor'); };
  });
