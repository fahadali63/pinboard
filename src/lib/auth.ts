// Google sign-in through Google Identity Services. Google's own button runs on this site's
// address, so the Google dialog says "Sign in to Pinboard" and shows pinboardai.netlify.app,
// not the database address. The ID token is handed to Supabase, which checks it and its nonce.
import { supabase } from './supabase';

export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

type Gsi = {
  accounts: { id: {
    initialize(o: Record<string, unknown>): void;
    renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  } };
};
declare global { interface Window { google?: Gsi } }

let loading: Promise<Gsi> | null = null;
function loadGsi(): Promise<Gsi> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google sign-in did not load')));
    s.onerror = () => { loading = null; reject(new Error('Google sign-in could not load. Check your connection.')); };
    document.head.appendChild(s);
  });
  return loading;
}

async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Renders Google's button into `el`. Resolves once it is on screen. */
export async function renderGoogleButton(el: HTMLElement, opts: { dark: boolean; width: number; onError: (m: string) => void }) {
  if (!GOOGLE_CLIENT_ID) throw new Error('Google sign-in is not configured');
  const g = await loadGsi();
  const nonce = crypto.randomUUID() + crypto.randomUUID();
  g.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    nonce: await sha256Hex(nonce),
    ux_mode: 'popup',
    use_fedcm_for_button: true,
    itp_support: true,
    callback: async ({ credential }: { credential: string }) => {
      const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce });
      if (error) opts.onError(error.message);
    },
  });
  el.replaceChildren();
  g.accounts.id.renderButton(el, {
    type: 'standard', theme: opts.dark ? 'filled_black' : 'outline', size: 'large', shape: 'rectangular',
    text: 'continue_with', logo_alignment: 'center', width: Math.min(400, Math.max(200, Math.round(opts.width))),
  });
}

/** Fallback when Google's script is blocked: the redirect flow through Supabase. */
export function googleRedirect() {
  return supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
}
