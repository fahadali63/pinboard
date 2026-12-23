// Alerts on this device. Three ways, one set of rules:
//  web: push from the server when signed in (works with the tab closed), else a timer while a tab is open
//  Android: handed to the phone's own scheduler, so they ring with the app closed and offline
//  desktop: timers in the app, which stays in the tray
import { go, snooze, state, sync, toggleReminder, useStore } from './store';
import { api, getSession } from './api';
import { desktop, isAndroid, isIos, isStandalone } from './platform';
import { upcomingAlerts, type LocalAlert } from './alerts';

export type AlertState = 'on' | 'off' | 'denied' | 'needs-install' | 'unsupported';
/** How far alerts reach once they are on. */
export type Reach = 'closed' | 'tray' | 'open';

const OFF = 'pinboard.alerts.off';
const isOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };
const setOff = (v: boolean) => { try { if (v) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch { /* ignore */ } };
// Resolves to the module, not the plugin: a plugin answers to any name, `then` included, so awaiting one never ends.
const LN = () => import('@capacitor/local-notifications');
const registration = async () => ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined);
const subscription = async () => (await registration())?.pushManager?.getSubscription() ?? null;

export async function alertState(): Promise<AlertState> {
  if (isAndroid) { const p = (await (await LN()).LocalNotifications.checkPermissions()).display; return p === 'denied' ? 'denied' : p === 'granted' && !isOff() ? 'on' : 'off'; }
  if (desktop) return isOff() ? 'off' : 'on';
  if (!('Notification' in window)) return isIos && !isStandalone ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && !isOff() ? 'on' : 'off';
}
export async function alertReach(): Promise<Reach> {
  if (isAndroid) return 'closed';
  if (desktop) return 'tray';
  return (await subscription().catch(() => null)) ? 'closed' : 'open';
}

const bytes = (s: string) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Signed in on the web: ask the server to send alerts, so they arrive with Pinboard closed. */
export async function linkPush() {
  const key = state().config?.push;
  if (isAndroid || desktop || !key || !getSession() || !('PushManager' in window) || Notification.permission !== 'granted' || isOff()) return false;
  const reg = await registration();
  if (!reg) return false;
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) as BufferSource });
  const j = sub.toJSON();
  await api('/api/push', { subscription: { endpoint: j.endpoint, keys: j.keys } });
  return true;
}

export async function enableAlerts(): Promise<AlertState> {
  setOff(false);
  if (isAndroid) {
    const { LocalNotifications: ln } = await LN();
    await ln.requestPermissions();
    // Without it Android may deliver a few minutes late, which is still fine.
    await plan();
    return alertState();
  }
  if (!desktop) {
    if (!('Notification' in window)) return alertState();
    if ((await Notification.requestPermission()) !== 'granted') return alertState();
    await linkPush().catch((e) => console.warn('push', e));
  }
  await plan();
  return alertState();
}

export async function disableAlerts() { setOff(true); await disablePush().catch(() => undefined); await plan(); }
export async function disablePush() {
  if (isAndroid) { const { LocalNotifications: ln } = await LN(); const p = await ln.getPending(); if (p.notifications.length) await ln.cancel({ notifications: p.notifications.map((n) => ({ id: n.id })) }); return; }
  const sub = await subscription();
  if (!sub) return;
  await api('/api/push', { endpoint: sub.endpoint }, 'DELETE').catch(() => undefined);
  await sub.unsubscribe();
}

export function handleAction(a: { action: string; reminderId?: string; url?: string }) {
  if (a.action === 'complete' && a.reminderId) toggleReminder(a.reminderId, true);
  else if (a.action === 'snooze' && a.reminderId) snooze(a.reminderId);
  else if (a.url) go(a.url);
}

// ── Planning ──

let timer: ReturnType<typeof setTimeout> | undefined;
let last = Date.now();
const id32 = (s: string) => { let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return Math.abs(h) || 1; };
const snoozeLabel = () => { const m = state().profile.settings.snoozeMinutes ?? 60; return m >= 60 ? `Snooze ${m / 60} ${m === 60 ? 'hour' : 'hours'}` : `Snooze ${m} min`; };

async function plan() {
  clearTimeout(timer);
  const s = state();
  if (!s.ready) return;
  const on = (await alertState().catch(() => 'off')) === 'on';
  if (isAndroid) return planAndroid(on);
  if (!on || (!desktop && await subscription().catch(() => null))) { last = Date.now(); return; }
  // Timers: look a day ahead, ring what came due since the last look, sleep until the next one.
  const now = Date.now();
  const list = upcomingAlerts(s.reminders, s.dates, s.profile, new Date(Math.max(last, now - 3600e3)), new Date(now + 864e5));
  for (const a of list.filter((x) => x.at.getTime() <= now)) show(a);
  last = now;
  const next = list.find((x) => x.at.getTime() > now);
  timer = setTimeout(() => void plan(), Math.min(next ? next.at.getTime() - now + 50 : 3600e3, 3600e3));
}

function show(a: LocalAlert) {
  if (desktop) { desktop.notify({ title: a.title, body: a.body, tag: a.tag, reminderId: a.reminderId, url: a.url, snooze: state().profile.settings.snoozeMinutes ?? 60 }); return; }
  void registration().then((reg) => {
    const data = { local: true, reminderId: a.reminderId, url: a.url };
    if (reg) return reg.showNotification(a.title, { body: a.body, tag: a.tag, icon: '/icons/app-icon-192.png', badge: '/icons/badge.png', data, ...(a.reminderId ? { actions: [{ action: 'complete', title: 'Done' }, { action: 'snooze', title: snoozeLabel() }] } : {}) } as NotificationOptions);
    const n = new Notification(a.title, { body: a.body, tag: a.tag });
    n.onclick = () => { window.focus(); go(a.url); };
  });
}

let planned = '';
async function planAndroid(on: boolean) {
  const s = state();
  const { LocalNotifications: ln } = await LN();
  const list = on ? upcomingAlerts(s.reminders, s.dates, s.profile, new Date(), new Date(Date.now() + 60 * 864e5), 60) : [];
  const key = JSON.stringify([list, snoozeLabel()]);
  if (key === planned) return;
  const old = (await ln.getPending()).notifications;
  if (old.length) await ln.cancel({ notifications: old.map((n) => ({ id: n.id })) });
  await ln.registerActionTypes({ types: [{ id: 'reminder', actions: [{ id: 'complete', title: 'Done' }, { id: 'snooze', title: snoozeLabel() }] }] });
  if (list.length) await ln.schedule({ notifications: list.map((a) => ({
    id: id32(a.tag + a.at.getTime()), title: a.title, body: a.body, channelId: 'reminders', smallIcon: 'ic_stat_pin', iconColor: '#CBEE5B',
    schedule: { at: a.at, allowWhileIdle: true }, extra: { reminderId: a.reminderId, url: a.url }, ...(a.reminderId ? { actionTypeId: 'reminder' } : {}),
  })) });
  planned = key;
}

/** Keeps planned alerts in step with the data. Call once. */
export async function startAlerts() {
  if (desktop) desktop.onAction(handleAction);
  if (isAndroid) {
    const { LocalNotifications: ln } = await LN();
    await ln.createChannel({ id: 'reminders', name: 'Reminders and dates', importance: 5, vibration: true });
    await ln.addListener('localNotificationActionPerformed', (e) => {
      const x = (e.notification.extra ?? {}) as { reminderId?: string; url?: string };
      handleAction({ action: e.actionId === 'tap' ? 'open' : e.actionId, ...x });
    });
  }
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'action') handleAction(e.data); else if (e.data?.type === 'synced') void sync(); });
  let wait: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(wait); wait = setTimeout(() => void plan().catch((e) => console.warn('alerts', e)), 400); };
  useStore.subscribe((a, b) => {
    if (a.reminders !== b.reminders || a.dates !== b.dates || a.profile !== b.profile || a.ready !== b.ready) soon();
    if (a.session !== b.session || a.config !== b.config) void linkPush().catch((e) => console.warn('push', e));
  });
  addEventListener('visibilitychange', soon);
  soon();
}
