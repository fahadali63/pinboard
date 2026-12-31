// Small shared pieces: buttons, dialogs, menus, switches, rings.
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Icon, Picture, type IconName } from './art';
import { dismissToast, go, useStore } from '../lib/store';

const wideQ = matchMedia('(min-width: 900px)');
export const useWide = () => useSyncExternalStore((f) => { wideQ.addEventListener('change', f); return () => wideQ.removeEventListener('change', f); }, () => wideQ.matches);

/** True on the phone's main screens, where a sideways swipe moves between screens. */
export const Paged = createContext(false);
/** The part of a phone screen that moves when it holds more than fits. Everything around it stays put. */
export const Pane = ({ children }: { children: ReactNode }) => <div className="pane">{children}</div>;

/** Re-renders now and then, so "Up next" and "Overdue" stay true. */
export function useTick(ms = 30e3) { const [n, set] = useState(0); useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]); return n; }

export function IB({ icon, label, tone = '', size, on, dot, onClick, disabled, iconSize }: { icon: IconName; label: string; tone?: string; size?: 'sm'; on?: boolean; dot?: boolean; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; disabled?: boolean; iconSize?: number }) {
  return <button type="button" className={`ib ${tone} ${size ?? ''}`} aria-label={label} title={label} aria-pressed={on} onClick={onClick} disabled={disabled}><Icon name={icon} size={iconSize ?? (size ? 20 : 22)} />{dot && <span className="dot" />}</button>;
}
export function Link({ to, children, className, ...rest }: { to: string; children: ReactNode; className?: string; 'aria-current'?: 'page' | 'true'; 'aria-label'?: string; title?: string; onClick?: () => void }) {
  return <a href={`#/${to}`} className={className} {...rest} onClick={(e) => { rest.onClick?.(); if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }}>{children}</a>;
}
export const Switch = ({ on, set, label, disabled }: { on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) => <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => set(!on)} />;
const lastAt = new Map<string, number>();
/** A few choices side by side, with a pill that slides to the chosen one. `tabs`: each choice is a page of its own, and the pill moves with the page. */
export function Seg<T extends string>({ value, set, options, label, tabs }: { value: T; set: (v: T) => void; options: { v: T; l: string }[]; label: string; tabs?: boolean }) {
  const at = Math.max(0, options.findIndex((o) => o.v === value)), paged = useContext(Paged), box = useRef<HTMLDivElement>(null);
  // On a computer the page is drawn anew, so the pill starts where it was and slides from there.
  useLayoutEffect(() => {
    if (!tabs || paged) return;
    const was = lastAt.get(label); lastAt.set(label, at);
    const el = box.current!;
    if (was === undefined || was === at || !el.isConnected) return;
    el.style.setProperty('--at', String(was)); void el.offsetWidth; el.style.setProperty('--at', String(at));
  }, []);
  return <div ref={box} className={`seg ${tabs ? 'tabs' : ''} ${tabs && paged ? 'driven' : ''}`} data-at={at} role="group" aria-label={label} style={{ ['--n' as string]: options.length, ['--at' as string]: at }}>{options.map((o) => <button type="button" key={o.v} aria-pressed={o.v === value} onClick={() => set(o.v)}><span>{o.l}</span></button>)}</div>;
}
export const Check = ({ on, late, toggle, label }: { on: boolean; late?: boolean; toggle: () => void; label: string }) => <button type="button" role="checkbox" className={`check ${late ? 'late' : ''}`} aria-checked={on} aria-label={label} onClick={(e) => { e.stopPropagation(); toggle(); }}><Icon name="check" size={15} w={3} /></button>;
/** A heading over a group of rows, with one thing to do on the right. */
export const Head = ({ title, end }: { title: ReactNode; end?: ReactNode }) => <div className="sect"><h2 className="h-t">{title}</h2>{end}</div>;
/** Urdu script needs taller lines than the rest. */
export const urdu = (t: ReactNode) => (typeof t === 'string' && /[\u0600-\u06ff]/.test(t) ? 'ur' : undefined);
/** `paper` puts the icon on a coloured round tile. */
export function Row({ icon, paper, title, sub, value, onClick, end, bad, to, lead }: { icon?: IconName; paper?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?: () => void; end?: ReactNode; bad?: boolean; to?: string; lead?: ReactNode }) {
  const inner = <>{lead}{icon && (paper ? <span className={`tile paper-${paper}`}><Icon name={icon} size={21} /></span> : <span className={bad ? 'dangertext' : ''}><Icon name={icon} size={22} /></span>)}<span className="tx"><b lang={urdu(title)} className={bad ? 'dangertext' : ''}>{title}</b>{sub && <span lang={urdu(sub)}>{sub}</span>}</span>{value !== undefined && <span className="val">{value}</span>}{end ?? ((onClick || to) && <Icon name="chevron-right" size={18} />)}</>;
  if (to) return <Link to={to} className="item">{inner}</Link>;
  return onClick ? <button type="button" className="item" onClick={onClick}>{inner}</button> : <div className="item">{inner}</div>;
}
export const Banner = ({ tone, icon = 'info', children }: { tone: 'info' | 'warn' | 'bad' | 'good'; icon?: IconName; children: ReactNode }) => <div className={`banner ${tone}`} role={tone === 'bad' ? 'alert' : undefined}><Icon name={icon} size={20} /><div className="grow">{children}</div></div>;
/** How much is done, one piece for each thing, or one line for amounts and long lists. */
export function Bars({ done, of, solid }: { done: number; of: number; solid?: boolean }) {
  if (solid || of > 12) return <div className="bars solid" aria-hidden="true"><i style={{ width: `${of ? Math.min(100, Math.max(0, (done / of) * 100)) : 0}%` }} /></div>;
  return <div className="bars" aria-hidden="true">{Array.from({ length: Math.max(1, of) }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}</div>;
}
/** The two big lines at the top of a screen: the fact, then what it is about. They shrink to fit, never wrap. */
export function Headline({ a, b }: { a: string; b: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => { el.style.fontSize = ''; el.style.lineHeight = ''; const w = Math.max(...[...el.children].map((c) => c.scrollWidth)), k = el.clientWidth / w; if (k < 1 && el.clientWidth) { const st = getComputedStyle(el), f = Math.max(0.55, k * 0.985); el.style.fontSize = `${parseFloat(st.fontSize) * f}px`; el.style.lineHeight = `${parseFloat(st.lineHeight) * f}px`; } };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [a, b]);
  return <div className="head2" ref={box}><span lang={urdu(a)}>{a}</span><span className="q" lang={urdu(b)}>{b}</span></div>;
}
export const Empty = ({ icon, title, children, big }: { icon: IconName; title: ReactNode; children?: ReactNode; big?: boolean }) => <div className="empty"><Picture icon={icon} size={big ? 208 : 168} /><h2 className="h-m">{title}</h2>{children}</div>;
/** A round day of the week with a tick in it. */
export const DayDot = ({ on, off, today, ahead, label, letter, run }: { on: boolean; off?: boolean; today?: boolean; ahead?: boolean; label: string; letter: string; run: () => void }) => <button type="button" className={`${off ? 'off' : ''} ${today ? 'td' : ''}`} aria-pressed={on} aria-label={label} disabled={ahead} onClick={run}><span aria-hidden="true">{letter}</span><i><Icon name="check" size={15} w={3} /></i></button>;
export function Field({ label, hint, bad, children }: { label: string; hint?: ReactNode; bad?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{(bad || hint) && <span className={`hint ${bad ? 'bad' : ''}`} role={bad ? 'alert' : undefined}>{bad || hint}</span>}</div>;
}

// ── Dialogs ──

/** A native modal dialog: traps focus, closes on Esc, a tap outside or the Android back button. */
export function Modal({ onClose, className, label, children }: { onClose: () => void; className: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    if (!d.open) { d.showModal(); (d.querySelector<HTMLElement>('[data-focus]') ?? d).focus({ preventScroll: true }); }
    return () => { d.close(); before?.focus?.({ preventScroll: true }); };
  }, []);
  const down = useRef(false);
  return createPortal(
    <dialog ref={ref} tabIndex={-1} className={className} aria-label={label} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); close.current(); }}
      onPointerDown={(e) => { down.current = e.target === ref.current; }} onClick={(e) => { if (e.target === ref.current && down.current) { const r = ref.current!.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close.current(); } }}>{children}</dialog>, document.body);
}
export function Sheet({ title, onClose, children, className = '', head }: { title?: string; onClose: () => void; children: ReactNode; className?: string; head?: ReactNode }) {
  const drag = useRef<{ y: number; el: HTMLElement } | null>(null);
  return (
    <Modal className={`sheet ${className}`} label={title ?? 'Dialog'} onClose={onClose}>
      <div className="body">
        <div style={{ touchAction: 'none', padding: '4px 0', margin: '-4px 0', flex: 'none' }} className="grabzone"
          onPointerDown={(e) => { drag.current = { y: e.clientY, el: e.currentTarget.closest('dialog')! }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (drag.current) drag.current.el.style.transform = `translateY(${Math.max(0, e.clientY - drag.current.y)}px)`; }}
          onPointerUp={(e) => { const d = drag.current; drag.current = null; if (!d) return; if (e.clientY - d.y > 90) onClose(); else d.el.style.transform = ''; }}><div className="grab" /></div>
        {head ?? (title && <div className="dhead"><h2 className="h-t">{title}</h2><IB icon="x" label="Close" tone="soft" size="sm" onClick={onClose} /></div>)}
        {children}
      </div>
    </Modal>
  );
}

export type MenuItem = { icon?: IconName; label: string; run?: () => void; danger?: boolean; checked?: boolean; color?: string } | 'line' | { over: string };
type MenuState = { items: MenuItem[]; x: number; y: number; dim: boolean } | null;
type Ask = { kind: 'confirm' | 'prompt'; title: string; text?: ReactNode; icon?: IconName; ok: string; cancel?: string; danger?: boolean; value?: string; secret?: boolean; placeholder?: string; done: (v: string | null) => void } | null;
const useHost = create<{ menu: MenuState; ask: Ask }>(() => ({ menu: null, ask: null }));

export function openMenu(e: { currentTarget: EventTarget | null; clientX?: number; clientY?: number; preventDefault?: () => void } | { x: number; y: number }, items: MenuItem[], dim = false) {
  let x: number, y: number;
  if ('x' in e) ({ x, y } = e);
  else { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); x = r.right; y = r.bottom + 6; }
  useHost.setState({ menu: { items, x, y, dim } });
}
export const confirm = (o: { title: string; text?: ReactNode; ok: string; danger?: boolean; icon?: IconName; cancel?: string }) => new Promise<boolean>((res) => useHost.setState({ ask: { kind: 'confirm', ...o, done: (v) => res(v !== null) } }));
export const prompt = (o: { title: string; text?: ReactNode; ok?: string; value?: string; secret?: boolean; placeholder?: string }) => new Promise<string | null>((res) => useHost.setState({ ask: { kind: 'prompt', ok: 'Save', ...o, done: res } }));

function MenuHost({ m }: { m: NonNullable<MenuState> }) {
  const box = useRef<HTMLDivElement>(null);
  const close = () => useHost.setState({ menu: null });
  useLayoutEffect(() => {
    const d = box.current!.closest('dialog')!;
    const w = d.offsetWidth, h = d.offsetHeight;
    d.style.left = `${Math.max(12, Math.min(m.x - w, innerWidth - w - 12))}px`;
    d.style.top = `${Math.max(12, Math.min(m.y, innerHeight - h - 12))}px`;
    d.querySelector('button')?.focus({ preventScroll: true });
  }, []);
  const move = (by: number) => { const b = [...box.current!.querySelectorAll('button')]; b[(b.indexOf(document.activeElement as HTMLButtonElement) + by + b.length) % b.length]?.focus(); };
  return (
    <Modal className={`menu ${m.dim ? 'dim' : ''}`} label="Menu" onClose={close}>
      <div ref={box} role="menu" onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } }}>
        {m.items.map((it, i) => it === 'line' ? <hr key={i} /> : 'over' in it ? <div key={i} className="over">{it.over}</div>
          : <button key={i} role="menuitem" className={it.danger ? 'dangertext' : ''} onClick={() => { close(); it.run?.(); }}>{it.color ? <span className="dotc" style={{ color: it.color, margin: '0 3px' }} /> : it.icon && <Icon name={it.icon} size={21} />}{it.label}{it.checked && <Icon name="check" size={18} />}</button>)}
      </div>
    </Modal>
  );
}
function AskHost({ a }: { a: NonNullable<Ask> }) {
  const [v, setV] = useState(a.value ?? '');
  const end = (r: string | null) => { useHost.setState({ ask: null }); a.done(r); };
  return (
    <Modal className="alert" label={a.title} onClose={() => end(null)}>
      {a.icon && <span className={`tile ${a.danger ? 'bad' : ''}`}><Icon name={a.icon} /></span>}
      <h2 className="h-t">{a.title}</h2>
      {a.text && <p className="muted">{a.text}</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (a.kind === 'confirm' || v.trim()) end(v.trim()); }}>
        {a.kind === 'prompt' && <input className="input" aria-label={a.title} autoFocus data-focus type={a.secret ? 'password' : 'text'} placeholder={a.placeholder} value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} />}
        <div className="acts"><button className={`btn ${a.danger ? 'danger-soft' : 'ink'}`} disabled={a.kind === 'prompt' && !v.trim()}>{a.ok}</button><button type="button" className="btn" onClick={() => end(null)}>{a.cancel ?? 'Cancel'}</button></div>
      </form>
    </Modal>
  );
}
function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const ref = useRef<HTMLDivElement>(null);
  // Shown in the top layer again for every message, so it also sits above open dialogs.
  useLayoutEffect(() => { const el = ref.current!; try { if (el.matches(':popover-open')) el.hidePopover(); if (toasts.length) el.showPopover(); } catch { /* older engine: plain fixed box */ } }, [toasts]);
  return <div ref={ref} popover="manual" className="toasts" role="status">{toasts.map((t) => <div key={t.id} className="toast">{t.icon && <Icon name={t.icon} />}<span>{t.text}</span>{t.action && <button onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}</div>)}</div>;
}
export function Hosts() {
  const { menu, ask } = useHost();
  return <>{menu && <MenuHost key={`${menu.x}${menu.y}`} m={menu} />}{ask && <AskHost key={ask.title} a={ask} />}<Toasts /></>;
}

/** Long press on touch, right click with a mouse. */
export function useHold(fn: (p: { x: number; y: number }) => void) {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fired = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => { fired.current = false; if (e.pointerType !== 'mouse') { const p = { x: e.clientX + 100, y: e.clientY }; t.current = setTimeout(() => { fired.current = true; navigator.vibrate?.(12); fn(p); }, 480); } },
    onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(t.current); },
    onPointerUp: () => clearTimeout(t.current), onPointerCancel: () => clearTimeout(t.current),
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); if (!fired.current && !t.current) fn({ x: e.clientX + 230, y: e.clientY }); t.current = undefined; },
    onClickCapture: (e: MouseEvent) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } },
  };
}
export { Icon };
