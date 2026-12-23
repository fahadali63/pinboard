// Locked notes: AES-GCM with a key derived from your notes password (PBKDF2, 250k rounds).
// The password never leaves the device; the account only stores ciphertext.
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let sessionKey: CryptoKey | null = null;
export const isUnlocked = () => sessionKey !== null;
export const forgetKey = () => { sessionKey = null; };

async function derive(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 250_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function seal(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  return { iv: b64(iv), data: b64(data) };
}
async function open(key: CryptoKey, box: { iv: string; data: string }) {
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) as BufferSource }, key, unb64(box.data) as BufferSource));
}

/** Creates the verifier stored in profile settings. */
export async function createPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt);
  sessionKey = key;
  return { salt: b64(salt), ...(await seal(key, 'pinboard-ok')) };
}

export async function unlock(password: string, check: { salt: string; iv: string; data: string }) {
  const key = await derive(password, unb64(check.salt));
  try {
    if ((await open(key, check)) !== 'pinboard-ok') return false;
    sessionKey = key;
    return true;
  } catch {
    return false;
  }
}

export async function encryptNote(payload: unknown) {
  if (!sessionKey) throw new Error('Locked');
  return JSON.stringify(await seal(sessionKey, JSON.stringify(payload)));
}
export async function decryptNote<T>(cipher: string): Promise<T> {
  if (!sessionKey) throw new Error('Locked');
  return JSON.parse(await open(sessionKey, JSON.parse(cipher))) as T;
}
