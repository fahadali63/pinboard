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
  const shown = useRef(at);
  const covered = useRef(!on);
  const [near, setNear] = useState(at);
  const [ready, setReady] = useState<ReadonlySet<number>>(new Set([at]));

  const finger = useRef(false), rest = useRef(0);
  const held = useRef(new Set<HTMLElement>()), twins = useRef<[number, boolean]>([-1, false]);

  /**
   * While two screens pass, the bar at the top and the switch under it hold still: each is moved back by as much as
   * its page has moved. The nearer page shows its own, so only the words and the pill appear to change.
   */
  const dock = (x: number) => {
    const el = box.current!, w = el.clientWidth, a = Math.floor(x + .001), f = x - a;
    if (f < .002) { for (const h of held.current) { h.style.transform = h.style.visibility = h.style.opacity = ''; for (const v of ['--at', '--lit']) if (h.style.getPropertyValue(v) && h.dataset.at) h.style.setProperty(v, v === '--at' ? h.dataset.at : '1'); } held.current.clear(); return; }
    const pages = [el.children[a], el.children[a + 1]] as HTMLElement[], near = f < .5 ? 0 : 1;
    if (!pages[1]) return;
    const put = (h: HTMLElement | null, k: string, v: string) => { if (h) { h.style.setProperty(k, v); held.current.add(h); } };
    const pair = (sel: string) => pages.map((p) => p.querySelector<HTMLElement>(sel));
    const still = (els: (HTMLElement | null)[], y = [0, 0]) => { put(els[0], 'transform', `translate(${f * w}px, ${y[0]}px)`); put(els[1], 'transform', `translate(${(f - 1) * w}px, ${y[1]}px)`); };
    const swap = (els: (HTMLElement | null)[]) => els.forEach((h, i) => put(h, 'visibility', i === near ? 'visible' : 'hidden'));
    const fade = (els: (HTMLElement | null)[]) => { put(els[0], 'opacity', String(Math.max(0, 1 - 2.4 * f))); put(els[1], 'opacity', String(Math.max(0, 2.4 * f - 1.4))); };
    const bars = pair('.thead');
    if (bars[0] && bars[1]) {
      still(bars); swap(pair('.thead .who')); fade(pair('.thead .grow'));
      const acts = pair('.thead .acts');
      if (twins.current[0] !== a) twins.current = [a, acts[0]?.innerHTML === acts[1]?.innerHTML];
      if (twins.current[1]) swap(acts); else fade(acts);
    }
    const notes = pair(':scope > .notice');
    if (notes[0] && notes[1]) { still(notes); swap(notes); }
    const segs = pair('.seg.tabs');
    if (segs[0] && segs[1] && segs[0].ariaLabel === segs[1].ariaLabel) {
      const y = segs.map((h) => h!.offsetTop), d = y[1] - y[0], at = Number(segs[0].dataset.at) + f;
      still(segs, [f * d, (f - 1) * d]); swap(segs);
      segs.forEach((h) => { put(h, '--at', String(at)); put(h, '--lit', String(Math.abs(1 - 2 * f))); });
    }
  };

  const mark = (spot: number) => nav.current?.style.setProperty('--x', String(spot));
  const place = (i: number) => { const el = box.current!; el.scrollLeft = i * el.clientWidth; dock(i); };

  /** A tap changes the screen in place: nothing travels, the pill slides over and what is new fades in. */
  const change = (from: number, to: number) => {
    if (calm.matches || document.documentElement.dataset.calm) return;
    const old = box.current!.children[from], page = box.current!.children[to], ease = 'cubic-bezier(.2, .8, .2, 1)';
    const was = old.querySelector<HTMLElement>('.seg.tabs'), seg = page.querySelector<HTMLElement>('.seg.tabs'), same = !!was && !!seg && was.ariaLabel === seg.ariaLabel;
    if (SPOT[from] !== SPOT[to]) nav.current?.querySelector('.lit')?.animate([{ transform: `translateX(${SPOT[from] * 100}%)` }, { transform: `translateX(${SPOT[to] * 100}%)` }], { duration: 260, easing: ease });
    if (same) {
      const d = was.offsetTop - seg.offsetTop;
      if (d) seg.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 240, easing: ease });
      seg.animate([{ transform: `translateX(${Number(was.dataset.at) * 100}%)` }, { transform: `translateX(${Number(seg.dataset.at) * 100}%)` }], { duration: 260, easing: ease, pseudoElement: '::before' });
    }
    for (const x of page.querySelectorAll<HTMLElement>(':scope > .in > *')) {
      if (x === seg) continue;
      if (x.classList.contains('thead')) { x.querySelector('.grow')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); continue; }
      x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: ease });
    }
  };

  // Whatever happened on the way, once nothing moves and no finger is down, exactly one screen fills the display.
  const settle = () => {
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      const el = box.current;
      if (!el || finger.current || covered.current || Math.abs(el.scrollLeft / el.clientWidth - shown.current) < .02) return;
      place(shown.current); setNear(shown.current); mark(SPOT[shown.current]);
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
    const el = box.current!, off = Math.abs(el.scrollLeft / el.clientWidth - at) > .02;
    if (from === at) {
      // A swipe can still be moving when a page opens on top, and end on the next screen underneath it.
      if (on && hidden) { if (off) { place(at); setNear(at); mark(SPOT[at]); } settle(); }
      return;
    }
    shown.current = at;
    setNear(at);
    if (!off) return; // a swipe brought us here
    place(at); mark(SPOT[at]);
    if (!hidden) change(from, at);
  }, [at, on]);
  useLayoutEffect(() => { mark(on ? SPOT[at] : Math.max(0, NAV.findIndex(([k]) => k === section))); }, [on, section, bar]);

  const scrolled = () => {
    settle();
    const el = box.current!, x = Math.max(0, Math.min(TABS.length - 1, el.scrollLeft / el.clientWidth));
    dock(x);
    const a = Math.floor(x), b = Math.min(TABS.length - 1, a + 1), i = Math.round(x);
    mark(SPOT[a] + (SPOT[b] - SPOT[a]) * (x - a));
    if (i !== near) setNear(i);
    if (Math.abs(x - i) > .02) return;
    if (on && i !== shown.current) { shown.current = i; go(TABS[i], { replace: true }); }
  };
  const money = on && TABS[at].startsWith('money') ? TABS[at] : null;
  const lit = on ? NAV[SPOT[near]][0] : section;

  return <>
    <Paged.Provider value={true}>
      <div ref={box} className={`pager ${on ? '' : 'under'}`} inert={!on} onScroll={scrolled} onTouchStart={() => { finger.current = true; }} onTouchEnd={(e) => { finger.current = e.touches.length > 0; settle(); }} onTouchCancel={() => { finger.current = false; settle(); }}>
        {TABS.map((t, i) => <section key={t} className={`tab t-${t.split('/')[0]}`} inert={i !== at}>{(ready.has(i) || i === at) && render(t)}</section>)}
      </div>
    </Paged.Provider>
    {bar && <div className="mnav">
      <nav ref={nav} aria-label="Main"><i className="lit" aria-hidden="true" />{NAV.map(([k, l, i]) => <Link key={k} to={k} className={lit === k ? 'on' : ''} aria-current={section === k ? 'page' : undefined} aria-label={l} title={l}><Icon name={i} size={24} /></Link>)}</nav>
      <IB icon="plus" label={money ? (money === 'money' ? 'Add spending' : 'Add a person') : 'Add anything'} tone="pin plus" iconSize={26} onClick={() => (money ? go(`${money}?add`) : openCapture())} />
    </div>}
  </>;
}
