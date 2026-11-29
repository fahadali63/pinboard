import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && anon);

export const supabase: SupabaseClient = configured
  ? createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : (null as unknown as SupabaseClient);

export async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const t = data.session?.access_token;
  return t ? { authorization: `Bearer ${t}` } : {};
}

/** POST to a Netlify Function with the user's session. Throws with a readable message. */
export const SIGN_IN_NEEDED = 'Sign in to use this. It runs on the Pinboard server, which needs your account.';

export async function api<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const auth = await authHeader();
  if (!auth.authorization) throw new Error(SIGN_IN_NEEDED);
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...auth },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

const signed = new Map<string, { url: string; exp: number }>();
/** Signed URL for a private attachment, cached for 50 minutes. */
export async function fileUrl(path: string) {
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from('attachments').createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error('No URL');
  signed.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60e3 });
  return data.signedUrl;
}

export async function uploadFile(userId: string, blob: Blob, name: string, folder = 'files') {
  if (!(await authHeader()).authorization) throw new Error('Sign in to add files. Files are kept in your account, not in this browser.');
  const clean = name.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'file';
  const path = `${userId}/${folder}/${crypto.randomUUID()}-${clean}`;
  const { error } = await supabase.storage.from('attachments').upload(path, blob, { contentType: blob.type || 'application/octet-stream' });
  if (error) throw error;
  return path;
}

export const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
