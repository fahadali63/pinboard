import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useStore } from '../lib/store';

/** Keep in step with --duration-exit in styles.css. */
const EXIT_MS = 140;

/** Plays the exit animation, then calls onClose. Repeat calls while closing are ignored. */
function useExit(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  latest.current = onClose;
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const close = useCallback(() => {
    if (timer.current) return;
    setClosing(true);
    timer.current = window.setTimeout(() => latest.current(), EXIT_MS);
  }, []);
  return [closing, close] as const;
}

/** Modal sheet: centered on desktop, bottom sheet on phones. Escape and scrim click close it. */
export function Sheet({ title, onClose: onClosed, children, footer, full, className = '', left }: {
  title?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; full?: boolean; className?: string; left?: ReactNode;
}) {
  const [closing, onClose] = useExit(onClosed);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector<HTMLElement>('[autofocus], input, textarea, button:not([data-skipfocus])');
    first?.focus();
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return createPortal(
    <div className="scrim" data-closing={closing || undefined} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className={`sheet ${full ? 'full' : ''} ${className}`}>
        {title !== undefined && (
          <div className="sheet-head">
            <div style={{ width: 72 }}>{left}</div>
            <h2>{title}</h2>
            <div style={{ width: 72, display: 'flex', justifyContent: 'flex-end' }}>
              <button className="icon-btn" onClick={onClose} aria-label="Close" data-skipfocus><Icon name="close" /></button>
            </div>
          </div>
        )}
        {children}
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export type MenuItem =
  | { label: string; icon?: Parameters<typeof Icon>[0]['name']; run: () => void; danger?: boolean; checked?: boolean }
  | { sep: true }
  | { custom: ReactNode };

/** Anchored popover menu with keyboard support. */
export function Menu({ anchor, items, onClose: onClosed }: { anchor: HTMLElement; items: MenuItem[]; onClose: () => void }) {
  const [closing, onClose] = useExit(onClosed);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const m = ref.current!.getBoundingClientRect();
    let left = Math.min(r.left, window.innerWidth - m.width - 8);
    let top = r.bottom + 4;
    if (top + m.height > window.innerHeight - 8) top = Math.max(8, r.top - m.height - 4);
    left = Math.max(8, left);
    setPos({ top, left });
    ref.current?.querySelector<HTMLElement>('button')?.focus();
  }, [anchor]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); anchor.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>(':scope > button') ?? [])];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', key); };
  }, [anchor, onClose]);
  return createPortal(
    <div ref={ref} className="menu" role="menu" style={pos} data-closing={closing || undefined}>
      {items.map((it, i) =>
        'sep' in it ? <hr key={i} /> : 'custom' in it ? <div key={i}>{it.custom}</div> : (
          <button key={i} role="menuitem" className={it.danger ? 'danger' : ''} onClick={() => { onClose(); it.run(); }}>
            {it.icon && <Icon name={it.icon} size={18} />}
            <span style={{ flex: 1 }}>{it.label}</span>
            {it.checked && <Icon name="check" size={16} />}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

/** Button that opens a Menu. */
export function MenuButton({ items, label, icon = 'more', className = 'icon-btn', children }: {
  items: MenuItem[] | (() => MenuItem[]); label: string; icon?: Parameters<typeof Icon>[0]['name']; className?: string; children?: ReactNode;
}) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <>
      <button className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!el}
        onClick={(e) => setEl(el ? null : e.currentTarget)}>
        {children ?? <Icon name={icon} />}
      </button>
      {el && <Menu anchor={el} items={typeof items === 'function' ? items() : items} onClose={() => setEl(null)} />}
    </>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  type Shown = (typeof toasts)[number] & { leaving?: boolean };
  const [shown, setShown] = useState<Shown[]>(toasts);
  // A toast removed from the store stays on screen while it plays its exit, then drops out.
  useEffect(() => {
    setShown((prev) => {
      const live = new Map(toasts.map((t) => [t.id, t]));
      const kept: Shown[] = prev.map((p) => (live.has(p.id) ? live.get(p.id)! : { ...p, leaving: true }));
      const known = new Set(prev.map((p) => p.id));
      return [...kept, ...toasts.filter((t) => !known.has(t.id))];
    });
  }, [toasts]);
  const anyLeaving = shown.some((t) => t.leaving);
  useEffect(() => {
    if (!anyLeaving) return;
    const id = window.setTimeout(() => setShown((prev) => prev.filter((t) => !t.leaving)), EXIT_MS);
    return () => window.clearTimeout(id);
  }, [anyLeaving, shown]);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {shown.map((t) => (
        <div className="toast" key={t.id} data-leaving={t.leaving || undefined}>
          <span>{t.text.split(/(\*[^*\n]+\*)/g).map((p, i) => (/^\*[^*]+\*$/.test(p) ? <b key={i}>{p.slice(1, -1)}</b> : p))}</span>
          {t.action && <button onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

/** Asks for text in a sheet. Resolves null on cancel. */
export function usePrompt() {
  const [state, setState] = useState<{ title: string; value: string; placeholder?: string; secret?: boolean; resolve: (v: string | null) => void } | null>(null);
  const ask = (title: string, value = '', opts: { placeholder?: string; secret?: boolean } = {}) =>
    new Promise<string | null>((resolve) => setState({ title, value, ...opts, resolve }));
  const node = state && (
    <Sheet title={state.title} onClose={() => { state.resolve(null); setState(null); }}
      footer={<>
        <button className="btn" onClick={() => { state.resolve(null); setState(null); }}>Cancel</button>
        <button className="btn primary" form="prompt-form" type="submit">OK</button>
      </>}>
      <form id="prompt-form" className="sheet-body" onSubmit={(e) => {
        e.preventDefault();
        const v = new FormData(e.currentTarget).get('v') as string;
        state.resolve(v); setState(null);
      }}>
        <input className="input" name="v" defaultValue={state.value} placeholder={state.placeholder} autoFocus
          type={state.secret ? 'password' : 'text'} autoComplete={state.secret ? 'current-password' : 'off'} />
      </form>
    </Sheet>
  );
  return { ask, node };
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />;
}

/** Destructive actions ask once, in a sheet, with a label that names the action. */
export function useConfirm() {
  const [state, setState] = useState<{ title: string; body?: string; action: string; resolve: (ok: boolean) => void } | null>(null);
  const confirm = (title: string, action: string, body?: string) => new Promise<boolean>((resolve) => setState({ title, action, body, resolve }));
  const close = (ok: boolean) => { state?.resolve(ok); setState(null); };
  const node = state && (
    <Sheet onClose={() => close(false)} className="alert">
      <div className="alert-body">
        <h2>{state.title}</h2>
        {state.body && <p>{state.body}</p>}
      </div>
      <div className="alert-actions">
        <button className="btn" onClick={() => close(false)}>Cancel</button>
        <button className="btn danger" autoFocus onClick={() => close(true)}>{state.action}</button>
      </div>
    </Sheet>
  );
  return { confirm, node };
}
