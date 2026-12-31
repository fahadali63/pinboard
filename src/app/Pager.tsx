// The phone layout: main screens side by side. They fill the screen, and a swipe left or right moves between them.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { go, openCapture } from '../lib/store';
import { Icon, IB, Link, Paged } from './ui';

/** In swiping order. Lists and Schedule sit between Reminders and Dates, as in the switch at the top of Reminders. */
export const TABS = ['board', 'dashboard', 'reminders', 'reminders/lists', 'reminders/schedule', 'dates', 'money', 'money/khata', 'settings'];
const NAV = [['board', 'Board', 'board'], ['dashboard', 'Dashboard', 'today'], ['reminders', 'Reminders', 'list'], ['dates', 'Dates', 'cake'], ['money', 'Money', 'wallet'], ['settings', 'Settings', 'settings']] as const;
/** Which place in the bar each screen lights up. */
const SPOT = TABS.map((t) => NAV.findIndex(([k]) => k === t.split('/')[0]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** `at` is the screen to show. While `on` is false another page covers the pager, which keeps its place. */
export function Pager({ at, on, bar, section, render }: { at: number; on: boolean; bar: boolean; section: string; render: (tab: string) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const target = useRef<number | null>(null); // where a tap is taking us; a finger cancels it
  const shown = useRef(at);
  const covered = useRef(!on);
  const [near, setNear] = useState(at);
  const [ready, setReady] = useState<ReadonlySet<number>>(new Set([at]));

  const finger = useRef(false), rest = useRef(0);

  const mark = (spot: number) => nav.current?.style.setProperty('--x', String(spot));
  const place = (i: number) => { const el = box.current!; el.scrollLeft = i * el.clientWidth; };

  // Whatever happened on the way, once nothing moves and no finger is down, exactly one screen fills the display.
  const settle = () => {
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      const el = box.current;
      if (!el || finger.current || covered.current || Math.abs(el.scrollLeft / el.clientWidth - shown.current) < .02) return;
      target.current = null; place(shown.current); setNear(shown.current); mark(SPOT[shown.current]);
    }, 350);
  };
  useEffect(() => () => clearTimeout(rest.current), []);

  useLayoutEffect(() => {
    place(at);
    let w = box.current!.clientWidth;
    const ro = new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - w) < 1) return; w = e.contentRect.width; place(shown.current); });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  // The neighbours are drawn once the screen itself is up, so a swipe never shows an empty page.
  useEffect(() => { const t = setTimeout(() => setReady((r) => new Set([...r, at - 1, at, at + 1])), 250); return () => clearTimeout(t); }, [at]);
  useLayoutEffect(() => {
    const from = shown.current, hidden = covered.current || !on;
    covered.current = !on;
    const el = box.current!;
    if (from === at) {
      // A swipe can still be moving when a page opens on top, and end on the next screen underneath it.
      if (on && hidden && Math.abs(el.scrollLeft / el.clientWidth - at) > .02) { target.current = null; place(at); setNear(at); mark(SPOT[at]); }
      if (on && hidden) settle();
      return;
    }
    shown.current = at;
    // A swipe brought us here. A scroll that was still on its way somewhere else is stopped.
    if (Math.abs(el.scrollLeft / el.clientWidth - at) < .02) { if (target.current !== null) { target.current = null; place(at); mark(SPOT[at]); } setNear(at); return; }
    if (Math.abs(at - from) > 1 || calm.matches || hidden) { target.current = null; place(at); setNear(at); mark(SPOT[at]); return; }
    target.current = at;
    el.scrollTo({ left: at * el.clientWidth, behavior: 'smooth' });
    // A browser may drop a smooth scroll. Never stay between two screens, or on the wrong one.
    const t = setTimeout(() => { if (target.current === at) { target.current = null; place(at); setNear(at); mark(SPOT[at]); } }, 900);
    return () => clearTimeout(t);
  }, [at, on]);
  useLayoutEffect(() => { mark(on ? SPOT[at] : Math.max(0, NAV.findIndex(([k]) => k === section))); }, [on, section, bar]);

  const scrolled = () => {
    settle();
    const el = box.current!, x = Math.max(0, Math.min(TABS.length - 1, el.scrollLeft / el.clientWidth));
    const a = Math.floor(x), b = Math.min(TABS.length - 1, a + 1), i = Math.round(x);
    mark(SPOT[a] + (SPOT[b] - SPOT[a]) * (x - a));
    if (i !== near) setNear(i);
    if (Math.abs(x - i) > .02) return;
    if (target.current !== null) { if (i === target.current) { target.current = null; if (on && i !== shown.current) place(shown.current); } return; }
    if (on && i !== shown.current) { shown.current = i; go(TABS[i], { replace: true }); }
  };
  const money = on && TABS[at].startsWith('money') ? TABS[at] : null;
  const lit = on ? NAV[SPOT[near]][0] : section;

  return <>
    <Paged.Provider value={true}>
      <div ref={box} className={`pager ${on ? '' : 'under'}`} inert={!on} onScroll={scrolled} onTouchStart={() => { target.current = null; finger.current = true; }} onTouchEnd={(e) => { finger.current = e.touches.length > 0; settle(); }} onTouchCancel={() => { finger.current = false; settle(); }} onWheel={() => { target.current = null; }}>
        {TABS.map((t, i) => <section key={t} className={`tab t-${t.split('/')[0]}`} inert={i !== at}>{(ready.has(i) || i === at) && render(t)}</section>)}
      </div>
    </Paged.Provider>
    {bar && <div className="mnav">
      <nav ref={nav} aria-label="Main"><i className="lit" aria-hidden="true" />{NAV.map(([k, l, i]) => <Link key={k} to={k} className={lit === k ? 'on' : ''} aria-current={section === k ? 'page' : undefined} aria-label={l} title={l}><Icon name={i} size={24} /></Link>)}</nav>
      <IB icon="plus" label={money ? (money === 'money' ? 'Add spending' : 'Add a person') : 'Add anything'} tone="pin plus" iconSize={26} onClick={() => (money ? go(`${money}?add`) : openCapture())} />
    </div>}
  </>;
}
