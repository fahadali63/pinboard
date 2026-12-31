// Draws someone's picture, and the pages where you choose yours.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BACKS, EXTRAS, FACES, HAIR, HAIR_COLORS, LETTER_COLORS, letterColor, PHOTO_MAX, SKIN, TOPS, type Avatar, type Face } from '../../shared/avatar';
import { initials } from '../lib/format';
import { back, go, saveProfile, saveSettings, state, toast, useStore } from '../lib/store';
import { Field, Icon, IB, Row, Sheet, useWide } from './ui';
import { Picture, type IconName } from './art';

const INK = '#0f143d';
const E = ({ x, y, r, f }: { x: number; y: number; r: number; f: string }) => <circle cx={x} cy={y} r={r} fill={f} />;
/** From the drawings in Figma, taken apart so hair, skin and clothes can be mixed. */
function Drawn({ f }: { f: Face }) {
  const { hair, hairColor: h, skin: s, top } = f, has = (x: string) => f.extras.includes(x), scarf = hair === 'scarf', beard = has('beard') && !scarf;
  return <g>
    <rect width="96" height="96" fill={f.back} />
    {hair === 'long' && <path fill={h} d="M25 64V40C25 26 35 17 48 17C61 17 71 26 71 40V64C65 68 59 67 57 64H39C36 67 30 68 25 64Z" />}
    {hair === 'straight' && <path fill={h} d="M24 82V40C24 26 34 17 48 17C62 17 72 26 72 40V82H24Z" />}
    {hair === 'bun' && <E x={48} y={15} r={9} f={h} />}
    {hair === 'pony' && <path fill={h} d="M60 24C74 24 78 38 72 58C65 54 62 48 63 38L60 24Z" />}
    <path fill={top} d="M12 96C12 79 27 71 48 71C69 71 84 79 84 96H12Z" />
    <path fill={s} d="M40 56H56V69C56 73.4 52.4 77 48 77C43.6 77 40 73.4 40 69V56Z" /><path fill={INK} opacity=".14" d="M40 60C45 64 51 64 56 60V64C51 68 45 68 40 64V60Z" />
    {!scarf && <><E x={30} y={44} r={4} f={s} /><E x={66} y={44} r={4} f={s} /></>}
    <ellipse cx="48" cy="42" rx="18" ry="20" fill={s} />
    {beard && <path fill={hair === 'cap' ? '#17131f' : h} d="M30 44C30 59 38 65 48 65C58 65 66 59 66 44C63 49 60 50 57 49C52 47 44 47 39 49C36 50 33 49 30 44Z" />}
    <E x={41} y={43} r={2.3} f={INK} /><E x={55} y={43} r={2.3} f={INK} />
    <path fill="none" stroke={beard ? '#fff' : INK} strokeWidth="2.2" strokeLinecap="round" d={beard ? 'M43 54C46 56.5 50 56.5 53 54' : 'M42 51.5C45 55 51 55 54 51.5'} />
    {['long', 'straight', 'bun', 'pony'].includes(hair) && <path fill={h} d="M29.5 39C30.5 26 38.5 21 48 21C57.5 21 65.5 26 66.5 39C58.5 38 52.5 35 48.5 30C44.5 36 37.5 39 29.5 39Z" />}
    {hair === 'short' && <path fill={h} d="M29 40C28 26 37 19 48 19C59 19 68 26 67 40C64 34 61 31 58 30C51 32 41 32 36 29C32 32 30 35 29 40Z" />}
    {hair === 'crop' && <path fill={h} d="M29 42C26 28 36 18 49 18C61 18 69 26 67 41C64 38 62 34 61 30C52 32 42 31 36 27C35 32 33 37 29 42Z" />}
    {hair === 'curls' && <path fill={h} d="M28 42C26 40 25.5 37 25.5 35C25.7 32 27.5 30 30 29C29.6 26 30.5 23 32.8 21C35 19 38 18.3 41 19C43 17 45.5 15.6 48.5 15.6C51.5 15.6 54 17 56 19C59 18 62.5 19 64.6 21.4C67 24 67.6 27 67 30C69 31 70.2 33.5 70.2 36C70.2 38.5 69.5 40.5 68 42C64 40 63 36 61 33C53 35 43 35 35 33C33 36 32 40 28 42Z" />}
    {hair === 'cap' && <><path fill={h} d="M28 37C28 24 37 18 48 18C59 18 68 24 68 37H28Z" /><path fill={h} d="M27 33.5H75C76.7 33.5 78 34.8 78 36.5C78 38.2 76.7 39.5 75 39.5H27V33.5Z" /><path fill={INK} opacity=".25" d="M27 33.5H75C76.7 33.5 78 34.8 78 36.5C78 38.2 76.7 39.5 75 39.5H27V33.5Z" /></>}
    {scarf && <><path fill={h} fillRule="evenodd" d="M48 13C31 13 22 25 22 42C22 55 22 66 27 76H69C74 66 74 55 74 42C74 25 65 13 48 13ZM48 25C58 25 63.5 33 63.5 42.5C63.5 52 57 61 48 61C39 61 32.5 52 32.5 42.5C32.5 33 38 25 48 25Z" /><path fill="none" stroke={INK} strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" d="M32 66C40 74 56 74 64 66" /></>}
    {has('glasses') && <g fill="none" stroke={INK} strokeWidth="2"><circle cx="40.5" cy="43" r="6" /><circle cx="55.5" cy="43" r="6" /><path d="M46.5 42H49.5" /></g>}
    {has('earrings') && !scarf && <><E x={29.5} y={51} r={2.6} f="#ffb21f" /><E x={66.5} y={51} r={2.6} f="#ffb21f" /></>}
  </g>;
}
const DOTS = ['x.x.x.xxx.x.x.x.xxx.x.x.x', 'x...x.xox..o.o..xox.x...x', '.xxx.xxoxxxoxoxxxoxx.xxx.', 'o.x.o.xox.xoxox.xox.o.x.o'];

/** `name` gives the letters and the colour when there is no picture. */
export function Pic({ a, name = '', size = 44 }: { a?: Avatar | null; name?: string; size?: number }) {
  const box = { width: size, height: size } as const;
  if (a?.k === 'photo') return <img className="pic" src={a.src} alt="" style={{ ...box, objectFit: 'cover' }} />;
  if (a?.k === 'face') return <svg className="pic" viewBox="0 0 96 96" style={box} aria-hidden="true"><Drawn f={a} /></svg>;
  if (a?.k === 'dots') return <svg className="pic" viewBox="0 0 96 96" style={{ ...box, background: '#fff', boxShadow: 'inset 0 0 0 1px var(--control)' }} aria-hidden="true">{[...DOTS[a.n % 4]].map((c, i) => c !== '.' && <circle key={i} cx={22 + (i % 5) * 13} cy={22 + Math.floor(i / 5) * 13} r="5" fill={c === 'o' ? '#ff4a1c' : '#111113'} />)}</svg>;
  const text = a?.k === 'letters' && a.text ? a.text : [...name.trim()][0]?.toUpperCase() ?? '';
  return <span className={`pic paper-${a?.k === 'letters' ? a.color : letterColor(name)}`} style={{ ...box, background: name || text ? 'var(--paper)' : 'var(--quiet)', fontSize: size * (text.length > 1 ? 0.36 : 0.42) }} aria-hidden="true">{text || <Icon name="user" size={size * 0.46} />}</span>;
}
/** The person using this Pinboard. */
export function Me({ size = 44 }: { size?: number }) {
  const a = useStore((s) => s.profile.settings.avatar), name = useStore((s) => s.profile.display_name || s.session?.user.name || s.session?.user.email || '');
  return <Pic a={a} name={name} size={size} />;
}
export const Stack = ({ people, size = 36 }: { people: { id: string; name: string; avatar?: Avatar | null }[]; size?: number }) => <span className="stack">{people.slice(0, 5).map((p) => <Pic key={p.id} a={p.avatar} name={p.name} size={size} />)}</span>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Swaps the picture, with a way back. */
export function setAvatar(a: Avatar | null, text = 'Looking good. That is your picture now.') {
  const old = state().profile.settings.avatar ?? null;
  if (same(old, a)) return;
  saveSettings({ avatar: a });
  toast(text, { label: 'Undo', run: () => saveSettings({ avatar: old }) }, 'check');
}

// ── Choosing yours ──

const Bar = ({ title, end, to = 'settings/profile' }: { title: string; end?: ReactNode; to?: string }) => { const wide = useWide(); return wide ? <div className="phead"><div className="row gap16"><IB icon="chevron-left" label="Back" onClick={() => back(to)} /><h1 className="h-l">{title}</h1></div>{end}</div> : <div className="mbar"><IB icon="chevron-left" label="Back" tone="bare" onClick={() => back(to)} /><h1 className="h-s">{title}</h1>{end ?? <span />}</div>; };
const Pickable = ({ on, label, run, children }: { on: boolean; label: string; run: () => void; children: ReactNode }) => <button type="button" role="radio" aria-checked={on} aria-label={label} className="pick" onClick={run}>{children}</button>;

const PHOTO = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
/** Opens the camera or the photo library, checks the file and hands it to the crop page. */
export function usePhoto(done: (f: File) => void) {
  const file = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState<{ title: string; text: string } | null>(null);
  const got = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { setWrong({ title: f.type.startsWith('video/') ? 'This file is a video' : 'This is not a photo', text: 'Use a photo: JPG, PNG or HEIC, up to 20 MB. Your old picture is still there.' }); return; }
    if (f.size > 20e6) { setWrong({ title: 'That photo is too big', text: 'Use one of up to 20 MB. Your old picture is still there.' }); return; }
    done(f);
  };
  const node = <><input ref={file} type="file" accept={PHOTO} hidden aria-label="Choose a photo" onChange={got} /><input ref={cam} type="file" accept="image/*" capture="user" hidden aria-label="Take a photo" onChange={got} />
    {wrong && <Sheet className="small" title="That one won't fit" onClose={() => setWrong(null)}><div className="empty"><Picture icon="image" size={150} /><h2 className="h-m">{wrong.title}</h2><p>{wrong.text}</p></div><button className="btn ink" onClick={() => { setWrong(null); file.current?.click(); }}>Choose another</button><button className="btn" onClick={() => { setWrong(null); go('settings/avatar'); }}>Pick an avatar</button></Sheet>}</>;
  return { choose: () => file.current?.click(), take: () => cam.current?.click(), node };
}

export function Profile() {
  const s = useStore();
  const wide = useWide();
  const a = s.profile.settings.avatar;
  const [open, setOpen] = useState(false), [crop, setCrop] = useState<File | null>(null), [bye, setBye] = useState(false);
  const [name, setName] = useState(s.profile.display_name ?? s.session?.user.name ?? '');
  const photo = usePhoto((f) => { setOpen(false); setCrop(f); });
  const put = () => { if (name.trim() !== (s.profile.display_name ?? '')) saveProfile({ display_name: name.trim() || null }); };
  const then = (fn: () => void) => () => { setOpen(false); fn(); };
  const way = (icon: IconName, color: string, title: string, sub: string | undefined, run: () => void) => <Row icon={icon} paper={color} title={title} sub={sub} onClick={run} />;
  if (crop) return <Crop file={crop} onClose={() => setCrop(null)} onAnother={photo.choose} extra={photo.node} />;
  return (
    <div className="in narrow"><Bar title="Your profile" to="settings" end={<button className="btn ink sm" onClick={() => { put(); back('settings'); }}>Save</button>} />
      <div className="col gap16" style={{ alignItems: 'center', padding: '10px 0 6px' }}>
        <button onClick={() => setOpen(true)} aria-label="Change your picture" className="bigpic"><Me size={wide ? 168 : 148} /></button>
        <button className={`btn ${a ? '' : 'pin'}`} onClick={() => setOpen(true)}><Icon name="camera" />{a ? 'Change picture' : 'Add a photo or avatar'}</button>
      </div>
      <Field label="Name" hint="Used to greet you.">{(id) => <input id={id} className="input" value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} onBlur={put} />}</Field>
      {s.session && <Field label="Email" hint="Used to sign in">{(id) => <input id={id} className="input" value={s.session!.user.email} readOnly disabled />}</Field>}
      <div className="banner"><Icon name="users" /><div className="grow">People you share a list with see your name and picture. Nobody else does.</div></div>
      {photo.node}
      {open && <Sheet className="small" title="Your picture" onClose={() => setOpen(false)}>
        <div className="group">{way('camera', 'peach', 'Take a photo', undefined, photo.take)}{way('image', 'blue', 'Choose a photo', undefined, photo.choose)}{way('smile', 'peach', 'Pick an avatar', '12 people, or make your own', then(() => go('settings/avatar')))}{way('type', 'lilac', 'Letters or a pattern', 'Simple and quick', then(() => go('settings/letters')))}</div>
        {a && <div className="group"><button className="item dangertext" onClick={then(() => setBye(true))}><Icon name="trash" /><span className="tx"><b>Remove my picture</b></span></button></div>}</Sheet>}
      {bye && <Sheet className="small" title="Take your picture down?" onClose={() => setBye(false)}>
        <div className="row" style={{ justifyContent: 'center', gap: 20 }}><Me size={92} /><Icon name="arrow-right" /><Pic name={name || s.session?.user.email || 'P'} size={92} /></div>
        <p className="muted center">Your letter takes its place, everywhere. You can put a picture back any time.</p>
        <button className="btn danger-soft" onClick={() => { setBye(false); setAvatar(null, 'Picture taken down'); }}>Take it down</button><button className="btn" onClick={() => setBye(false)}>Keep it</button></Sheet>}
    </div>
  );
}

/** Moves and sizes a photo under a circle, then keeps a small square of it. */
function Crop({ file, onClose, onAnother, extra }: { file: File; onClose: () => void; onAnother: () => void; extra: ReactNode }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null), [bad, setBad] = useState(false);
  const [turn, setTurn] = useState(0), [zoom, setZoom] = useState(1), [at, setAt] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null), [side, setSide] = useState(300);
  const touch = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => { setImg(null); setBad(false); setTurn(0); setZoom(1); setAt({ x: 0, y: 0 }); let live = true; const u = URL.createObjectURL(file), i = new Image(); i.onload = () => live && setImg(i); i.onerror = () => live && setBad(true); i.src = u; return () => { live = false; URL.revokeObjectURL(u); }; }, [file]);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => setSide(e.contentRect.width)); ro.observe(el); return () => ro.disconnect(); }, [img]);
  const flip = turn % 2 === 1, iw = img ? (flip ? img.naturalHeight : img.naturalWidth) : 1, ih = img ? (flip ? img.naturalWidth : img.naturalHeight) : 1;
  const ring = side * 0.8, k = (ring / Math.min(iw, ih)) * zoom, mx = Math.max(0, (iw * k - ring) / 2), my = Math.max(0, (ih * k - ring) / 2);
  const hold = (p: { x: number; y: number }) => ({ x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) });
  const c = hold(at);
  const move = (e: React.PointerEvent) => {
    const m = touch.current, old = m.get(e.pointerId);
    if (!old) return;
    if (m.size === 2) { const o = [...m].find(([id]) => id !== e.pointerId)![1]; const d = (p: { x: number; y: number }) => Math.hypot(p.x - o.x, p.y - o.y); setZoom((z) => Math.max(1, Math.min(4, z * (d({ x: e.clientX, y: e.clientY }) / Math.max(1, d(old)))))); }
    else setAt(hold({ x: c.x + e.clientX - old.x, y: c.y + e.clientY - old.y }));
    m.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const drop = (e: React.PointerEvent) => touch.current.delete(e.pointerId);
  const use = () => {
    for (const [px, q] of [[256, 0.86], [256, 0.7], [192, 0.7], [128, 0.7]] as const) {
      const cv = document.createElement('canvas'); cv.width = cv.height = px;
      const g = cv.getContext('2d')!, r = px / ring;
      g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
      g.translate(px / 2 + c.x * r, px / 2 + c.y * r); g.rotate((turn * Math.PI) / 2); g.scale(k * r, k * r);
      g.imageSmoothingQuality = 'high'; g.drawImage(img!, -img!.naturalWidth / 2, -img!.naturalHeight / 2);
      const src = cv.toDataURL('image/jpeg', q);
      if (src.length <= PHOTO_MAX) { setAvatar({ k: 'photo', src }); onClose(); return; }
    }
    toast('That photo did not work. Try another one.');
  };
  return (
    <div className="in narrow"><div className="mbar"><IB icon="x" label="Cancel" tone="bare" onClick={onClose} /><h1 className="h-s">Move and crop</h1><span /></div>
      {bad ? <div className="empty" style={{ flex: 1 }}><Picture icon="image" /><h2 className="h-m">This photo can't be opened here</h2><p>Some phones save photos in a format this browser can't read. A JPG or PNG always works.</p><button className="btn ink" onClick={onAnother}>Choose another</button></div> : <>
        <div className="crop" ref={box} role="img" aria-label="Your photo. Drag to move it, use the slider to size it." style={{ height: side }} onPointerDown={(e) => { touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
          {img && <img src={img.src} alt="" draggable={false} style={{ width: img.naturalWidth * k, height: img.naturalHeight * k, transform: `translate(-50%, -50%) translate(${c.x}px, ${c.y}px) rotate(${turn * 90}deg)` }} />}<i style={{ width: ring, height: ring }} /></div>
        <label className="row"><Icon name="image" size={16} /><input type="range" className="range" min="1" max="4" step="0.01" aria-label="Size" value={zoom} onChange={(e) => setZoom(+e.target.value)} /><Icon name="image" size={24} /></label>
        <div className="row gap8"><button className="btn sm" onClick={() => { setTurn((turn + 1) % 4); setAt({ x: 0, y: 0 }); }}><Icon name="rotate" size={18} />Turn</button><button className="btn sm" onClick={onAnother}><Icon name="image" size={18} />Another photo</button></div>
        <button className="btn pin foot" disabled={!img} onClick={use}>Use this</button></>}{extra}</div>
  );
}

const HAIR_NAMES: Record<string, string> = { long: 'Long hair', straight: 'Straight hair', bun: 'Bun', pony: 'Ponytail', curls: 'Curls', short: 'Short hair', crop: 'Side parting', cap: 'Cap', scarf: 'Headscarf', none: 'No hair' };
export function PickAvatar() {
  const cur = useStore((s) => s.profile.settings.avatar);
  const [f, setF] = useState<Face>(() => (cur?.k === 'face' ? cur : FACES[0]));
  const [own, setOwn] = useState(() => state().route.query.has('own'));
  const [part, setPart] = useState<'Hair' | 'Skin' | 'Extras' | 'Top' | 'Back'>('Hair');
  const put = (p: Partial<Face>) => setF({ ...f, ...p });
  const use = () => { setAvatar(f); back('settings/profile'); };
  const colors = (list: readonly string[], key: 'hairColor' | 'skin' | 'top' | 'back', label: string) => <div className="swatches" role="radiogroup" aria-label={label}>{list.map((c, i) => <Pickable key={c} on={f[key] === c} label={`${label} ${i + 1}`} run={() => put({ [key]: c })}><i style={{ background: c }} /></Pickable>)}</div>;
  return (
    <div className="in narrow"><Bar title={own ? 'Make your own' : 'Pick an avatar'} end={own ? <IB icon="undo" label="Start over" tone="bare" onClick={() => setF(FACES[0])} /> : undefined} />
      <div style={{ display: 'grid', justifyItems: 'center' }}><Pic a={f} size={own ? 150 : 132} /></div>
      {!own ? <><div className="faces" role="radiogroup" aria-label="Avatar">{FACES.map((x, i) => <Pickable key={i} on={same(x, f)} label={`Avatar ${i + 1}, ${HAIR_NAMES[x.hair].toLowerCase()}`} run={() => setF(x)}><Pic a={x} size={68} /></Pickable>)}</div><button className="btn sm" style={{ alignSelf: 'start' }} onClick={() => setOwn(true)}><Icon name="pencil" size={18} />Change this one</button></>
        : <><div className="chips" role="group" aria-label="Part">{(['Hair', 'Skin', 'Extras', 'Top', 'Back'] as const).map((p) => <button key={p} className="chip" aria-pressed={part === p} onClick={() => setPart(p)}>{p}</button>)}</div>
          {part === 'Hair' && <><div className="faces five" role="radiogroup" aria-label="Hair">{HAIR.map((h) => <Pickable key={h} on={f.hair === h} label={HAIR_NAMES[h]} run={() => put({ hair: h })}><Pic a={{ ...f, hair: h }} size={58} /></Pickable>)}</div><h2 className="h-s">Colour</h2>{colors(HAIR_COLORS, 'hairColor', 'Hair colour')}</>}
          {part === 'Skin' && colors(SKIN, 'skin', 'Skin')}
          {part === 'Extras' && <div className="faces five" role="group" aria-label="Extras">{EXTRAS.map((x) => <button key={x} type="button" className="pick" aria-pressed={f.extras.includes(x)} aria-label={x[0].toUpperCase() + x.slice(1)} onClick={() => put({ extras: f.extras.includes(x) ? f.extras.filter((y) => y !== x) : [...f.extras, x] })}><Pic a={{ ...f, extras: [x] }} size={58} /></button>)}</div>}
          {part === 'Top' && colors(TOPS, 'top', 'Clothes')}{part === 'Back' && colors(BACKS, 'back', 'Background')}</>}
      <button className="btn pin foot" onClick={use}>Use this</button></div>
  );
}

const PAPER_NAMES: Record<string, string> = { peach: 'Pink', green: 'Mint', blue: 'Sky', yellow: 'Butter', lilac: 'Lilac', sand: 'Stone' };
export function PickLetters() {
  const cur = useStore((s) => s.profile.settings.avatar), name = useStore((s) => s.profile.display_name || s.session?.user.name || s.session?.user.email || '');
  const [a, setA] = useState<Avatar>(() => (cur?.k === 'letters' || cur?.k === 'dots' ? cur : { k: 'letters', text: name ? initials(name).slice(0, 1) : 'P', color: letterColor(name) }));
  const text = a.k === 'letters' ? a.text : initials(name || 'P').slice(0, 1);
  return (
    <div className="in narrow"><Bar title="Letters or a pattern" />
      <div style={{ display: 'grid', justifyItems: 'center' }}><Pic a={a} size={132} name={name} /></div>
      <Field label="Up to two letters">{(id) => <input id={id} className="input" value={text} autoCapitalize="characters" onChange={(e) => setA({ k: 'letters', text: [...e.target.value.trim()].slice(0, 2).join(''), color: a.k === 'letters' ? a.color : 'blue' })} />}</Field>
      <h2 className="h-s">Colour</h2><div className="faces six" role="radiogroup" aria-label="Colour">{LETTER_COLORS.map((c) => <Pickable key={c} on={a.k === 'letters' && a.color === c} label={PAPER_NAMES[c]} run={() => setA({ k: 'letters', text, color: c })}><Pic a={{ k: 'letters', text, color: c }} name={name} size={48} /></Pickable>)}</div>
      <h2 className="h-s">Or a pattern</h2><div className="faces five" role="radiogroup" aria-label="Pattern">{[0, 1, 2, 3].map((n) => <Pickable key={n} on={a.k === 'dots' && a.n === n} label={`Pattern ${n + 1}`} run={() => setA({ k: 'dots', n })}><Pic a={{ k: 'dots', n }} size={58} /></Pickable>)}</div>
      <button className="btn pin foot" disabled={a.k === 'letters' && !a.text} onClick={() => { setAvatar(a); back('settings/profile'); }}>Use this</button></div>
  );
}
