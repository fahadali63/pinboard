import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, IB, Modal, Banner, useWide, confirm } from '../ui';
import { loadImage, warp, applyFilter, toBlob, defaultCorners, scaledCopy, type Pt, type Filter } from '../../lib/scan';
import { api, blobToBase64 } from '../../lib/api';
import { saveFile } from '../../lib/files';
import { plural } from '../../lib/format';
import { toast, useStore } from '../../lib/store';

type Page = { key: string; src: HTMLCanvasElement; corners: Pt[]; filter: Filter; thumb: string };
export type ScanResult = { pdf: string; pages: string[]; name: string; text: string; size: number };
const FILTERS: Record<Filter, string> = { color: 'Original', enhance: 'Enhanced', gray: 'Grayscale', bw: 'B & W' };

/** Camera, corners, filters, then one PDF with readable text. Everything but reading happens on the device. */
export function Scanner({ onDone, onClose }: { onDone: (r: ScanResult) => void; onClose: () => void }) {
  const wide = useWide();
  const [pages, setPages] = useState<Page[]>([]);
  const [cur, setCur] = useState(0);
  const [mode, setMode] = useState<'camera' | 'edit' | 'save'>(wide ? 'edit' : 'camera');
  const [step, setStep] = useState({ n: 0, of: 1, text: '' });
  const [auto, setAuto] = useState(true);
  const ai = useStore((s) => !!s.config?.ai && !!s.session && s.online);
  const files = useRef<HTMLInputElement>(null);

  const detect = useCallback(async (page: Page, say = false) => {
    if (!ai) { if (say) toast('Finding the page by itself needs an account and a connection. Drag the corners instead.'); return; }
    try {
      const data = await blobToBase64(await toBlob(scaledCopy(page.src, 1024), 'image/jpeg', 0.8));
      const out = await api<{ found?: boolean; corners?: { x: number; y: number }[] }>('/api/vision', { mode: 'corners', data, mime: 'image/jpeg' });
      if (out.found && out.corners?.length === 4) setPages((ps) => ps.map((p) => (p.key === page.key ? { ...p, corners: out.corners!.map((c) => ({ x: (c.x / 1000) * p.src.width, y: (c.y / 1000) * p.src.height })) } : p)));
      else if (say) toast("Couldn't find a page. Drag the corners to its edges.");
    } catch (e) { if (say) toast((e as Error).message); }
  }, [ai]);

  function add(srcs: HTMLCanvasElement[]) {
    const fresh = srcs.map((src): Page => ({ key: crypto.randomUUID(), src, corners: defaultCorners(src.width, src.height), filter: 'enhance', thumb: scaledCopy(src, 160).toDataURL('image/jpeg', 0.7) }));
    if (!fresh.length) return;
    setCur(pages.length);
    setPages((p) => [...p, ...fresh]);
    setMode('edit');
    if (auto) for (const p of fresh) void detect(p);
  }
  async function addFiles(list: FileList | File[] | null) {
    const out: HTMLCanvasElement[] = [];
    for (const f of [...(list ?? [])]) { try { out.push(await loadImage(f)); } catch { toast(`${f.name} is not a photo Pinboard can read. Attach it to the note instead.`); } }
    add(out);
  }
  const page = pages[cur];
  const patch = (x: Partial<Page>) => setPages((ps) => ps.map((p, i) => (i === cur ? { ...p, ...x } : p)));
  const close = async () => { if (!pages.length || await confirm({ title: 'Leave without saving?', text: `${plural(pages.length, 'page')} will be lost.`, ok: 'Leave', danger: true })) onClose(); };

  function rotate() {
    const c = document.createElement('canvas');
    c.width = page.src.height; c.height = page.src.width;
    const x = c.getContext('2d')!;
    x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(page.src, 0, 0);
    patch({ src: c, corners: page.corners.map((p) => ({ x: page.src.height - p.y, y: p.x })).map((_, i, a) => a[(i + 3) % 4]), thumb: scaledCopy(c, 160).toDataURL('image/jpeg', 0.7) });
  }

  async function save() {
    setMode('save');
    const say = async (n: number, text: string) => { setStep({ n, of: pages.length * 2 + 1, text }); await new Promise((r) => setTimeout(r, 30)); };
    try {
      const blobs: Blob[] = [];
      const { jsPDF } = await import('jspdf');
      let pdf: InstanceType<typeof jsPDF> | null = null;
      for (const [i, p] of pages.entries()) {
        await say(i, `Straightening page ${i + 1}`);
        const c = applyFilter(warp(p.src, p.corners), p.filter);
        const w = c.width / 2, h = c.height / 2, way = w > h ? 'landscape' : 'portrait';
        if (pdf) pdf.addPage([w, h], way); else pdf = new jsPDF({ unit: 'pt', format: [w, h], orientation: way, compress: true });
        const b = await toBlob(c, 'image/jpeg', 0.82);
        blobs.push(b);
        pdf.addImage(new Uint8Array(await b.arrayBuffer()), 'JPEG', 0, 0, w, h);
      }
      const name = `Scan ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.pdf`;
      const main = await saveFile(pdf!.output('blob'), name, 'scan');
      const ids: string[] = [];
      for (const [i, b] of blobs.entries()) ids.push((await saveFile(b, `${name} page ${i + 1}.jpg`, 'scan')).id);
      let text = '';
      if (ai) for (const [i, b] of blobs.entries()) {
        await say(pages.length + i, `Reading the text on page ${i + 1}`);
        try { text += (text ? '\n\n' : '') + (await api<{ text: string }>('/api/vision', { mode: 'ocr', data: await blobToBase64(b), mime: 'image/jpeg' })).text; }
        catch (e) { toast(`Saved without text. ${(e as Error).message}`); break; }
      }
      onDone({ pdf: main.id, pages: ids, name, text, size: main.size });
      onClose();
    } catch (e) { toast(`Couldn't save the scan. ${(e as Error).message}`); setMode('edit'); }
  }

  const input = <input ref={files} type="file" accept="image/*" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />;
  if (mode === 'camera') return <Modal className="full cam" label="Scan" onClose={close}>{input}<Camera auto={auto && ai} canAuto={ai} setAuto={setAuto} count={pages.length} thumb={pages.at(-1)?.thumb} onShot={(c) => add([c])} onPick={() => files.current?.click()} onClose={pages.length ? () => setMode('edit') : close} /></Modal>;
  if (mode === 'save') return (
    <Modal className="full" label="Saving scan" onClose={() => undefined}>
      <div className="in" style={{ alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, textAlign: 'center' }}>
        <div className="row" style={{ justifyContent: 'center' }}>{pages.slice(0, 3).map((p, i) => <img key={p.key} src={p.thumb} alt="" style={{ height: 150, borderRadius: 16, rotate: `${(i - 1) * 5}deg`, boxShadow: 'var(--e2)', marginLeft: i ? -40 : 0 }} />)}</div>
        <h2 className="h1">Reading your pages</h2>
        <p className="muted" role="status">{step.text}</p>
        <div style={{ width: 260, height: 8, borderRadius: 9, background: 'var(--surface-3)' }}><div style={{ width: `${Math.max(6, (step.n / step.of) * 100)}%`, height: 8, borderRadius: 9, background: 'var(--volt)', transition: 'width .3s' }} /></div>
        <p className="small muted">{ai ? 'Once it has been read, you can search for any word on it.' : 'Sign in to also search for words on your scans.'}</p>
      </div>
    </Modal>
  );
  return (
    <Modal className="full" label="Scan" onClose={close}>
      {input}
      <div className="in" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files); }}>
        <div className="bar">
          <IB icon="x" label="Close scanner" onClick={close} />
          <span className="h3 mid">{page ? `Page ${cur + 1} of ${pages.length}` : 'Scan'}</span>
          <div className="row gap8">{pages.length > 0 && <button className="btn ink sm" onClick={() => (wide ? files.current?.click() : setMode('camera'))}><Icon name="plus" size={17} />Add page</button>}</div>
        </div>
        <div style={{ display: 'flex', flex: 1, minHeight: 0, flexDirection: wide ? 'row' : 'column', gap: 16, padding: wide ? '0 16px 16px' : 0 }}>
          <div className="stagebox" style={{ background: 'var(--surface-3)', borderRadius: wide ? 32 : 0 }}>
            {page ? <CornerEditor page={page} onChange={(corners) => patch({ corners })} /> : (
              <div className="empty"><span className="tile brand round" style={{ width: 56, height: 56 }}><Icon name="scan" size={26} /></span><h2 className="h2">Scan a page</h2><p>Use this device's camera, or drop photos of your pages here.</p><div className="row gap8 wrap" style={{ justifyContent: 'center' }}><button className="btn volt" onClick={() => setMode('camera')}><Icon name="scan" />Use camera</button><button className="btn ink" onClick={() => files.current?.click()}>Choose photos</button></div></div>
            )}
          </div>
          {page && <div className="col gap12" style={{ width: wide ? 340 : undefined, padding: wide ? 0 : '4px 16px calc(env(safe-area-inset-bottom) + 18px)', justifyContent: wide ? 'space-between' : undefined }}>
            <div className="col gap12">
              {!wide && <p className="small muted center">Drag the corners to the edges of your page.</p>}
              {wide && <Banner tone="info">Drag the corners to the edges of your page.</Banner>}
              <div className="chips" role="group" aria-label="Look">{(Object.keys(FILTERS) as Filter[]).map((f) => <button key={f} className="chip sm" aria-pressed={page.filter === f} onClick={() => patch({ filter: f })}>{FILTERS[f]}</button>)}</div>
              <div className="chips">
                <button className="chip sm" onClick={rotate}><Icon name="rotate" size={16} />Rotate</button>
                <button className="chip sm" onClick={() => detect(page, true)}><Icon name="sparkle" size={16} />Find page</button>
                <button className="chip sm" onClick={() => patch({ corners: defaultCorners(page.src.width, page.src.height) })}>Reset corners</button>
                <button className="chip sm dangertext" onClick={() => { setPages((ps) => ps.filter((_, i) => i !== cur)); setCur(Math.max(0, cur - 1)); if (pages.length === 1 && !wide) setMode('camera'); }}>Delete</button>
              </div>
              {pages.length > 1 && <div className="chips">{pages.map((p, i) => <button key={p.key} aria-label={`Page ${i + 1}`} aria-current={i === cur} onClick={() => setCur(i)} style={{ flex: 'none', borderRadius: 12, overflow: 'hidden', boxShadow: i === cur ? '0 0 0 2.5px var(--text)' : 'none', margin: 3 }}><img src={p.thumb} alt="" style={{ width: 52, height: 64, objectFit: 'cover' }} /></button>)}</div>}
            </div>
            <button className="btn volt block" onClick={save}>{pages.length > 1 ? `Save ${pages.length} pages as PDF` : 'Save as PDF'}</button>
          </div>}
        </div>
      </div>
    </Modal>
  );
}

function Camera({ auto, canAuto, setAuto, count, thumb, onShot, onPick, onClose }: { auto: boolean; canAuto: boolean; setAuto: (v: boolean) => void; count: number; thumb?: string; onShot: (c: HTMLCanvasElement) => void; onPick: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  useEffect(() => {
    let gone = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } } }).then((st) => {
      if (gone) { st.getTracks().forEach((t) => t.stop()); return; }
      track.current = st.getVideoTracks()[0];
      video.current!.srcObject = st;
      if ((track.current.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch(false);
    }).catch(() => setErr(true)) ?? setErr(true);
    return () => { gone = true; track.current?.stop(); };
  }, []);
  function shoot() {
    const v = video.current!;
    if (!v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    navigator.vibrate?.(10);
    onShot(c);
  }
  return (
    <div className="in">
      <div className="bar">
        <IB icon="x" label="Close scanner" tone="soft" onClick={onClose} />
        {canAuto && <button className="chip sm mid" style={{ background: 'var(--ink-800)', color: '#fff' }} aria-pressed={auto} onClick={() => setAuto(!auto)}><span className="dotc" style={{ color: auto ? 'var(--volt)' : 'var(--ink-500)' }} />Auto-detect</button>}
        {torch !== null ? <IB icon="zap" label="Light" tone="soft" on={torch} onClick={() => { void track.current?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); }} /> : <span style={{ width: 44 }} />}
      </div>
      <div className="stagebox">
        {err ? <div className="empty" style={{ color: '#fff' }}><Icon name="scan" size={34} /><h2 className="h2">No camera to use</h2><p style={{ color: '#b5b9ae' }}>Allow the camera for Pinboard, or choose photos you already took.</p><button className="btn volt" onClick={onPick}>Choose photos</button></div>
          : <><video ref={video} autoPlay playsInline muted aria-label="Camera" /><p className="chip sm" style={{ position: 'absolute', bottom: 18, background: 'var(--ink-900)', color: '#fff' }}>Fit the page inside the picture</p></>}
      </div>
      <div className="camfoot">
        <IB icon="clip" label="Choose photos" tone="soft" onClick={onPick} />
        <button className="shutter" aria-label="Take photo" onClick={shoot} disabled={err} />
        {thumb ? <button onClick={onClose} aria-label={`Review ${plural(count, 'page')}`} style={{ position: 'relative' }}><img src={thumb} alt="" style={{ width: 48, height: 58, objectFit: 'cover', borderRadius: 12 }} /><span style={{ position: 'absolute', top: -8, right: -8, width: 24, height: 24, borderRadius: 99, background: 'var(--volt)', color: '#0c0e0b', font: '600 12px/24px var(--body)' }}>{count}</span></button> : <span />}
      </div>
    </div>
  );
}

function CornerEditor({ page, onChange }: { page: Page; onChange: (c: Pt[]) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [disp, setDisp] = useState({ w: 0, h: 0 });
  const drag = useRef<number | null>(null);

  useEffect(() => {
    const c = canvas.current!;
    const fit = () => {
      const box = holder.current!.parentElement!.getBoundingClientRect();
      const s = Math.min((box.width - 40) / page.src.width, (box.height - 40) / page.src.height);
      const w = Math.round(page.src.width * s), h = Math.round(page.src.height * s);
      c.width = w; c.height = h;
      c.getContext('2d')!.drawImage(page.src, 0, 0, w, h);
      setDisp({ w, h });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(holder.current!.parentElement!);
    return () => ro.disconnect();
  }, [page.src]);

  const k = disp.w / page.src.width || 1;
  const pts = page.corners.map((p) => ({ x: p.x * k, y: p.y * k }));
  const move = (e: React.PointerEvent) => {
    if (drag.current === null) return;
    const r = canvas.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(disp.w, e.clientX - r.left)) / k;
    const y = Math.max(0, Math.min(disp.h, e.clientY - r.top)) / k;
    onChange(page.corners.map((p, i) => (i === drag.current ? { x, y } : p)));
  };

  return (
    <div className="corner" ref={holder} style={{ width: disp.w, height: disp.h }}
      onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
      <canvas ref={canvas} />
      <svg viewBox={`0 0 ${disp.w} ${disp.h}`}>
        <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={11} tabIndex={0} aria-label={['Top left', 'Top right', 'Bottom right', 'Bottom left'][i] + ' corner'}
            onPointerDown={(e) => { drag.current = i; (e.target as Element).setPointerCapture(e.pointerId); }}
            onPointerMove={move} onPointerUp={() => (drag.current = null)}
            onKeyDown={(e) => {
              const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
              if (!d) return;
              e.preventDefault();
              onChange(page.corners.map((c, j) => (j === i ? { x: c.x + d[0] / k, y: c.y + d[1] / k } : c)));
            }} />
        ))}
      </svg>
    </div>
  );
}
