// Signing in: an emailed code or link, Google in a browser, or this device's browser for the apps.
import { api, randomToken, sha256Hex, type Session, type User } from '../lib/api';
import { clashes, go, signIn, state, toast } from '../lib/store';
import { isNative, openExternal, SITE } from '../lib/platform';
import { confirm } from './ui';

/** Signs in, first checking that unsent changes of another account would not be lost. */
export async function finish(s: Session) {
  if (clashes(s.user) && !(await confirm({ title: 'Switch accounts?', text: 'This device has changes from another account that were never sent. They will be deleted if you continue.', ok: 'Switch', danger: true }))) return;
  await signIn(s);
  // The apps were waiting for this browser to sign in.
  const waiting = sessionStorage.getItem('pinboard.approve');
  const list = sessionStorage.getItem('pinboard.join'), ask = sessionStorage.getItem('pinboard.connect');
  if (ask) { sessionStorage.removeItem('pinboard.connect'); go(`connect?${ask}`, { replace: true }); return; }
  if (list) { sessionStorage.removeItem('pinboard.join'); go(`join/${list}`, { replace: true }); return; }
  if (waiting) { sessionStorage.removeItem('pinboard.approve'); location.hash = `link=${waiting}`; return; }
  go(state().profile.settings.notifyAsked ? 'board' : 'notifications', { replace: true });
}
export const sendEmail = (email: string) => api('/api/auth/email', { email });
export const verify = async (body: { email: string; code: string } | { link: string }) => finish(await api<Session>('/api/auth/verify', body));

type Google = { accounts: { id: { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void } } };
/** Google's own button, drawn into `el`. Needs a normal browser: Google refuses app windows. */
export async function googleButton(el: HTMLElement, clientId: string) {
  if (!(window as { google?: Google }).google) await new Promise<void>((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = () => res(); s.onerror = () => rej(new Error('Google could not load.')); document.head.append(s); });
  const nonce = randomToken();
  const g = (window as { google?: Google }).google!;
  g.accounts.id.initialize({ client_id: clientId, nonce: await sha256Hex(nonce), callback: async ({ credential }: { credential: string }) => { try { await finish(await api<Session>('/api/auth/google', { credential, nonce })); } catch (e) { toast((e as Error).message); } } });
  el.replaceChildren();
  g.accounts.id.renderButton(el, { theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(400, el.clientWidth || 340) });
}

export const matchCode = (hash: string) => { const n = parseInt(hash.slice(0, 8), 16) % 10000; return String(n).padStart(4, '0'); };
/** Apps: open the website, approve there, and this app picks the session up. */
export async function viaBrowser(onCode: (c: string) => void, signal: AbortSignal) {
  const secret = randomToken(36);
  const hash = await sha256Hex(secret);
  onCode(matchCode(hash));
  await openExternal(`${SITE}/app/#link=${hash}`);
  for (let i = 0; i < 150 && !signal.aborted; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    if (signal.aborted) return;
    const out = await api<Partial<Session> & { waiting?: boolean }>('/api/auth/device', { secret }).catch((e) => { if (e.code === 'offline') return { waiting: true } as Partial<Session> & { waiting?: boolean }; throw e; });
    if (out.token) { await finish(out as Session & { user: User }); return; }
  }
  if (!signal.aborted) throw new Error('That took too long. Try again.');
}
export { isNative };
