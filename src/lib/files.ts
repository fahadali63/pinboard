// Scans, photos, recordings and files: kept on the device, sent to the account in 4 MB parts.
import { get, tx, all, type FileRec } from './idb';
import { request, getSession, ApiError } from './api';

const PART = 4_000_000;
export const MAX_FILE = 25_000_000;
const urls = new Map<string, string>();

export async function saveFile(blob: Blob, name: string, kind: 'scan' | 'image' | 'audio' | 'file') {
  if (blob.size > MAX_FILE) throw new Error(`${name} is over 25 MB.`);
  const id = crypto.randomUUID();
  const mime = (blob.type || 'application/octet-stream').split(';')[0];
  await tx(['files', 'uploads'], 'readwrite', (o) => { o('files').put({ id, blob, name, mime, kind, size: blob.size } satisfies FileRec); o('uploads').put(1, id); });
  return { id, mime, size: blob.size };
}

/** A file that already has an id, from a backup. */
export const putFile = (f: FileRec) => tx(['files', 'uploads'], 'readwrite', (o) => { o('files').put(f); o('uploads').put(1, f.id); });

/** The file from this device, or from the account (then kept here for next time). */
export async function readFile(id: string): Promise<FileRec> {
  const here = await get<FileRec>('files', id);
  if (here) return here;
  if (!getSession()) throw new ApiError('That file is on another device.', 404);
  const first = await request(`/api/files/${id}?part=0`);
  const h = (k: string) => decodeURIComponent(first.headers.get(k) ?? '');
  const parts = [await first.blob()];
  for (let i = 1; i < Number(h('x-parts') || 1); i++) parts.push(await (await request(`/api/files/${id}?part=${i}`)).blob());
  const mime = h('x-mime') || 'application/octet-stream';
  const blob = new Blob(parts, { type: mime });
  const rec: FileRec = { id, blob, name: h('x-name') || 'file', mime, kind: 'file', size: blob.size };
  await tx(['files'], 'readwrite', (o) => { o('files').put(rec); }).catch(() => undefined);
  return rec;
}

export async function fileUrl(id: string) {
  let u = urls.get(id);
  if (!u) { u = URL.createObjectURL((await readFile(id)).blob); urls.set(id, u); }
  return u;
}

export async function removeFiles(ids: string[]) {
  if (!ids.length) return;
  for (const id of ids) { const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id); }
  await tx(['files', 'uploads'], 'readwrite', (o) => { for (const id of ids) { o('files').delete(id); o('uploads').delete(id); } });
}

export const waitingUploads = () => tx<IDBValidKey[]>(['uploads'], 'readonly', (o) => o('uploads').getAllKeys());
export const localFiles = () => all<FileRec>('files');

export async function uploadWaiting() {
  for (const key of await waitingUploads()) {
    const id = String(key);
    const f = await get<FileRec>('files', id);
    if (f) {
      const parts = Math.max(1, Math.ceil(f.size / PART));
      for (let i = 0; i < parts; i++) {
        const q = new URLSearchParams({ part: String(i), parts: String(parts), name: f.name, mime: f.mime, kind: f.kind });
        await request(`/api/files/${id}?${q}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: f.blob.slice(i * PART, (i + 1) * PART) });
      }
    }
    await tx(['uploads'], 'readwrite', (o) => { o('uploads').delete(id); });
  }
}
