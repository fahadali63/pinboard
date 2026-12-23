// Where Pinboard is running: a browser, the Android app or the desktop app.
import { Capacitor } from '@capacitor/core';

type Desktop = {
  platform: string;
  notify(n: { title: string; body: string; tag: string; reminderId?: string; url?: string; snooze: number }): void;
  onAction(cb: (a: { action: 'open' | 'complete' | 'snooze'; reminderId?: string; url?: string }) => void): void;
  setTheme(t: 'system' | 'light' | 'dark'): void;
  openAtLogin(on?: boolean): Promise<boolean>;
};
declare global { interface Window { pinboardDesktop?: Desktop } }

export const desktop = window.pinboardDesktop;
export const isAndroid = Capacitor.isNativePlatform();
export const isNative = isAndroid || !!desktop;
/** The address of the server. Same origin on the web; built into the apps. */
export const API_BASE = isNative ? (import.meta.env.VITE_API_BASE as string | undefined) || 'https://pinboardai.netlify.app' : '';
export const SITE = isNative ? API_BASE : location.origin;
export const VERSION = __APP_VERSION__;
export const isMac = /mac|iphone|ipad/i.test(navigator.userAgent);
export const isIos = /iphone|ipad/i.test(navigator.userAgent);
export const isStandalone = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export const deviceWord = isAndroid || /android|iphone/i.test(navigator.userAgent) ? 'phone' : 'computer';

/** Opens a web page outside the app. */
export async function openExternal(url: string) {
  if (isAndroid) { const { Browser } = await import('@capacitor/browser'); await Browser.open({ url }); return; }
  window.open(url, '_blank', 'noopener');
}
