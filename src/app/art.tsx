// The mark, the wordmark, icons and the pictures of a card held by a pin.
import { ICONS, type IconName } from '../components/icons';

/** A card with a bite out of its corner, and the pin that sits in it. On a 64 square. */
export const CARD = 'M32.29 12C32.1 12.97 32 13.97 32 15C32 24.39 39.61 32 49 32C50.03 32 51.03 31.9 52 31.71V44C52 51.73 45.73 58 38 58H20C12.27 58 6 51.73 6 44V26C6 18.27 12.27 12 20 12H32.29Z';
type On = 'surface' | 'dark';
export function Mark({ size = 28, on = 'surface' }: { size?: number; on?: On }) {
  return <svg width={size} height={size} viewBox="4 1 59 59" aria-hidden="true" style={{ flex: 'none' }}><path d={CARD} fill={on === 'dark' ? '#fff' : 'var(--text)'} /><circle cx="49" cy="15" r="12" fill="#ff4a1c" /></svg>;
}
/** The name with a pin for the dot of its i. */
export function Logo({ size = 26, on = 'surface' }: { size?: number; on?: On }) {
  return (
    <span className="logo" role="img" aria-label="Pinboard" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.26 }}>
      <Mark size={size} on={on} />
      <span aria-hidden="true" style={{ font: `700 ${size * 1.08}px/1 var(--sans)`, letterSpacing: '-.05em', color: on === 'dark' ? '#fff' : undefined }}>p<span style={{ position: 'relative' }}>ı<i style={{ position: 'absolute', left: '50%', top: '.28em', width: '.225em', height: '.225em', marginLeft: '-.125em', borderRadius: 99, background: '#ff4a1c' }} /></span>nboard</span>
    </span>
  );
}
/** The app icon: white card, orange pin, black tile. */
export const AppTile = ({ size = 40 }: { size?: number }) => <span style={{ display: 'grid', placeItems: 'center', width: size, height: size, flex: 'none', borderRadius: size * 0.26, background: '#111113', boxShadow: '0 0 0 1px var(--brand-line)' }}><Mark size={size * 0.66} on="dark" /></span>;

export function Icon({ name, size = 20, w = 2 }: { name: IconName; size?: number; w?: number }) {
  const [line, dots] = ICONS[name].split('|');
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={line} />{dots && <path d={dots} fill="currentColor" stroke="none" />}</svg>;
}

/** Every empty, waiting and error screen: a sheet of paper, a black card with what it is about, and the pin. */
export function Picture({ icon, size = 208 }: { icon: IconName; size?: number }) {
  return <div className="art" style={{ width: size, height: size * 0.846, fontSize: size / 208 }} aria-hidden="true"><i className="behind" /><i className="front"><Icon name={icon} size={52 * (size / 208)} w={2} /></i><i className="dot" /></div>;
}
export const Wave = ({ live, n = 34, h = 26 }: { live?: boolean; n?: number; h?: number }) => <span className={`wave${live ? ' live' : ''}`} style={{ height: h }} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} style={{ height: `${Math.round(14 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 70 * (1 - Math.abs(i / (n - 1) - 0.5)) + 10)}%`, animationDelay: `${(i * 97) % 500}ms` }} />)}</span>;
export type { IconName };
