// The mark, the wordmark and the paper-and-pin pictures.
import type { ReactNode } from 'react';
import { ICONS, type IconName } from '../components/icons';

export function Mark({ size = 28, on = 'surface' }: { size?: number; on?: 'surface' | 'dark' | 'volt' }) {
  const stem = on === 'volt' ? '#0c0e0b' : on === 'dark' ? '#fafaf7' : 'var(--stem)';
  return (
    <svg width={size * 0.88} height={size} viewBox="0 0 44 50" aria-hidden="true">
      <rect width="16.66" height="49.97" rx="8.33" fill={stem} />
      <circle cx="25.74" cy="18.17" r="18.17" fill={on === 'volt' ? '#0c0e0b' : '#cbee5b'} />
      <circle cx="25.74" cy="18.17" r="5.3" fill={on === 'volt' ? '#cbee5b' : '#0c0e0b'} />
    </svg>
  );
}
export function Logo({ size = 26, on = 'surface' }: { size?: number; on?: 'surface' | 'dark' | 'volt' }) {
  return (
    <span className="logo" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.32 }}>
      <Mark size={size} on={on} />
      <span style={{ font: `700 ${size * 0.86}px/1 var(--display)`, letterSpacing: '-.03em', color: on === 'volt' ? '#0c0e0b' : on === 'dark' ? '#fff' : undefined }}>pinboard<span style={{ color: on === 'volt' ? undefined : 'var(--volt-500)' }}>.</span></span>
    </span>
  );
}
export function Icon({ name, size = 20, w = 1.75 }: { name: IconName; size?: number; w?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={ICONS[name]} /></svg>;
}

const sheet = (bg: string, w: number, h: number, x: number, y: number, r: number, extra: object = {}) => ({ position: 'absolute' as const, width: w, height: h, left: x, top: y, rotate: `${r}deg`, borderRadius: 22, background: bg, ...extra });
/** A pin leaning over the top of a note. */
export const Pin = ({ size = 44, x, y, on = 'surface' }: { size?: number; x: number | string; y: number; on?: 'surface' | 'volt' }) => <span style={{ position: 'absolute', left: x, top: y, rotate: '14deg' }}>{on === 'volt' ? <Mark size={size} on="volt" /> : <Mark size={size} />}</span>;

export function Groceries({ w = 210, tilt = 6, pin = 'surface' as 'surface' | 'volt' }) {
  return (
    <div className="paper-yellow" style={{ position: 'relative', width: w, padding: '26px 20px 20px', borderRadius: 24, background: 'var(--paper)', color: 'var(--on-paper)', rotate: `${tilt}deg`, boxShadow: 'var(--e3)' }}>
      <Pin size={52} x="46%" y={-30} on={pin} />
      <div style={{ font: '600 21px/26px var(--display)' }}>Groceries</div>
      {['Onions, 2 kg', 'Tomatoes', 'Milk'].map((t, i) => (
        <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 9, fontSize: 14, opacity: i ? 1 : 0.6, textDecoration: i ? 'none' : 'line-through' }}>
          <span style={{ display: 'grid', placeItems: 'center', width: 18, height: 18, borderRadius: 9, boxShadow: 'inset 0 0 0 1.6px currentColor', background: i ? 'none' : 'currentColor' }}>{!i && <span style={{ color: 'var(--paper)' }}><Icon name="check" size={11} w={3} /></span>}</span>{t}
        </div>
      ))}
    </div>
  );
}
export function PaperPile({ volt = false }: { volt?: boolean }) {
  return (
    <div style={{ position: 'relative', width: 330, height: volt ? 330 : 236, margin: '0 auto' }} aria-hidden="true">
      <div style={sheet('var(--p-lilac)', 116, 128, volt ? -26 : 4, 44, 8)} />
      <div style={sheet(volt ? 'var(--p-blue)' : 'var(--p-green)', 128, 122, volt ? 214 : 206, volt ? 22 : 32, -8)} />
      <div style={sheet('var(--p-peach)', 112, volt ? 104 : 92, volt ? 28 : 30, volt ? 176 : 136, volt ? 3 : 5)} />
      {volt && <div style={sheet('var(--p-white)', 104, 88, 188, 186, -6)} />}
      <div style={{ position: 'absolute', left: 74, top: 28 }}><Groceries w={186} pin={volt ? 'volt' : 'surface'} /></div>
    </div>
  );
}

/** Two sheets and a pin on a soft circle, with a small badge: every empty and error screen uses one. */
export function Sticker({ a, b = 'var(--surface)', badge, tone = 'ink', pin = true, big = false, children }: { a?: string; b?: string; badge?: IconName; tone?: 'ink' | 'volt' | 'bad' | 'warn'; pin?: boolean; big?: boolean; children?: ReactNode }) {
  const bg = { ink: '#141612', volt: '#cbee5b', bad: '#ffc2ba', warn: '#ffe3a0' }[tone];
  const fg = { ink: '#cbee5b', volt: '#0c0e0b', bad: '#c23a28', warn: '#141612' }[tone];
  return (
    <div className="art" style={{ position: 'relative', width: 210, height: 186, scale: big ? '1.15' : undefined }} aria-hidden="true">
      <div style={{ position: 'absolute', left: 16, top: 0, width: 178, height: 178, borderRadius: 999, background: 'var(--brand-soft)' }} />
      {a && <div style={sheet(a, 100, 112, 8, 42, -8, { boxShadow: 'var(--e2)' })} />}
      <div style={sheet(b, a ? 108 : 114, a ? 118 : 134, a ? 88 : 48, a ? 32 : 24, a ? 7 : -4, { boxShadow: 'var(--e2)', display: 'grid', placeItems: 'center' })}>{children}</div>
      {pin && <Pin size={50} x={a ? 126 : 88} y={a ? 10 : -4} />}
      {badge && <span style={{ position: 'absolute', left: a ? 78 : 128, bottom: a ? 6 : 2, display: 'grid', placeItems: 'center', width: 50, height: 50, borderRadius: 99, background: bg, color: fg, boxShadow: '0 0 0 4px var(--canvas)' }}><Icon name={badge} size={22} /></span>}
    </div>
  );
}
export const Wave = ({ live, n = 17 }: { live?: boolean; n?: number }) => <span className={`wave${live ? ' live' : ''}`} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} style={{ height: 6 + Math.abs(Math.sin(i * 1.7) * 18), animationDelay: `${(i * 97) % 500}ms` }} />)}</span>;
export type { IconName };
