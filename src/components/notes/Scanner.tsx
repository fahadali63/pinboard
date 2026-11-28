import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../ui';
import { Icon } from '../Icon';
import { loadImage, warp, applyFilter, toBlob, defaultCorners, scaledCopy, type Pt, type Filter } from '../../lib/scan';
import { api, blobToBase64, uploadFile } from '../../lib/supabase';
import { useStore } from '../../lib/store';

type Page = { src: HTMLCanvasElement; corners: Pt[]; filter: Filter; thumb: string };

export type ScanResult = { pdfPath: string; pagePaths: string[]; name: string; text: string; size: number };

/** CamScanner / Apple Notes style scanner: capture pages, adjust corners, pick a filter, save as PDF + text. */
export function Scanner({ onDone, onClose }: { onDone: (r: ScanResult) => void; onClose: () => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [readText, setReadText] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const userId = useStore((s) => s.session?.user.id);
  const toast = useStore((s) => s.toast);

  useEffect(() => { fileRef.current?.click(); }, []);

  async function add(files: FileList | null) {
    if (!files?.length) { if (!pages.length) onClose(); return; }
    setBusy('Loading…');
    const added: Page[] = [];
    for (const f of [...files]) {
      const src = await loadImage(f);
      const page: Page = { src, corners: defaultCorners(src.width, src.height), filter: 'enhance', thumb: scaledCopy(src, 160).toDataURL('image/jpeg', 0.7) };
      added.push(page);
    }
    setPages((p) => [...p, ...added]);
    setCur(pages.length);
    setBusy(null);
    // Ask Gemini for document edges; keep the default inset if it can't find them.
    for (const [i, page] of added.entries()) detect(pages.length + i, page);
  }

  async function detect(index: number, page: Page) {
    try {
      const small = scaledCopy(page.src, 1024);
      const data = await blobToBase64(await toBlob(small, 'image/jpeg', 0.8));
      const out = await api<{ found?: boolean; corners?: { x: number; y: number }[] }>('/api/vision', { mode: 'corners', data, mime: 'image/jpeg' });
      if (out.found && out.corners?.length === 4) {
        const c = out.corners.map((p) => ({ x: (p.x / 1000) * page.src.width, y: (p.y / 1000) * page.src.height }));
        setPages((ps) => ps.map((p, i) => (i === index ? { ...p, corners: c } : p)));
      }
    } catch { /* manual corners still work */ }
  }

  const page = pages[cur];
  const setPage = (patch: Partial<Page>) => setPages((ps) => ps.map((p, i) => (i === cur ? { ...p, ...patch } : p)));

  async function save() {
    if (!userId || !pages.length) return;
    try {
      setBusy('Straightening pages…');
      const outs: HTMLCanvasElement[] = [];
      for (const p of pages) outs.push(applyFilter(warp(p.src, p.corners), p.filter));

      setBusy('Building PDF…');
      const { jsPDF } = await import('jspdf');
      const first = outs[0];
      const pdf = new jsPDF({ unit: 'pt', format: [first.width * 0.5, first.height * 0.5], compress: true });
      const blobs: Blob[] = [];
      for (const [i, c] of outs.entries()) {
        const w = c.width * 0.5, h = c.height * 0.5;
        if (i > 0) pdf.addPage([w, h], w > h ? 'landscape' : 'portrait');
        const b = await toBlob(c, 'image/jpeg', 0.82);
        blobs.push(b);
        pdf.addImage(new Uint8Array(await b.arrayBuffer()), 'JPEG', 0, 0, w, h);
      }
      const pdfBlob = pdf.output('blob');
      const stamp = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
      const name = `Scan ${stamp}.pdf`;

      setBusy('Uploading…');
      const pdfPath = await uploadFile(userId, pdfBlob, name, 'scans');
      const pagePaths: string[] = [];
      for (const [i, b] of blobs.entries()) pagePaths.push(await uploadFile(userId, b, `page-${i + 1}.jpg`, 'scans'));

      let text = '';
      if (readText) {
        setBusy('Reading text…');
        for (const b of blobs) {
          try {
            const out = await api<{ text: string }>('/api/vision', { mode: 'ocr', data: await blobToBase64(b), mime: 'image/jpeg' });
            text += (text ? '\n\n' : '') + out.text;
          } catch (e) { toast(`Saved without text: ${(e as Error).message}`); break; }
        }
      }
      onDone({ pdfPath, pagePaths, name, text, size: pdfBlob.size });
      onClose();
    } catch (e) {
      toast(`Scan failed: ${(e as Error).message}`);
      setBusy(null);
    }
  }

  return (
    <Sheet full title={pages.length ? `Scan · page ${cur + 1} of ${pages.length}` : 'Scan documents'} onClose={onClose}>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <div className="scan-stage">
        {page ? <CornerEditor page={page} onChange={(corners) => setPage({ corners })} /> : (
          <button className="btn big primary" onClick={() => fileRef.current?.click()}><Icon name="scan" /> Take photo or choose images</button>
        )}
        {busy && <div className="scrim" style={{ position: 'absolute', color: '#fff', fontWeight: 600 }}>{busy}</div>}
      </div>
      {page && (
        <div className="ink-tools">
          <div className="seg" role="group" aria-label="Filter">
            {(['color', 'enhance', 'gray', 'bw'] as Filter[]).map((f) => (
              <button key={f} aria-pressed={page.filter === f} onClick={() => setPage({ filter: f })}>{{ color: 'Original', enhance: 'Enhanced', gray: 'Grayscale', bw: 'Black & white' }[f]}</button>
            ))}
          </div>
          <button className="btn" onClick={() => setPage({ corners: defaultCorners(page.src.width, page.src.height) })}>Reset corners</button>
          <button className="btn" onClick={() => detect(cur, page)}>Auto-detect</button>
          <button className="btn" onClick={() => {
            // Rotate 90° clockwise.
            const c = document.createElement('canvas');
            c.width = page.src.height; c.height = page.src.width;
            const ctx = c.getContext('2d')!;
            ctx.translate(c.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(page.src, 0, 0);
            setPage({ src: c, corners: defaultCorners(c.width, c.height), thumb: scaledCopy(c, 160).toDataURL('image/jpeg', 0.7) });
          }}>Rotate</button>
          <button className="btn danger" onClick={() => { setPages((ps) => ps.filter((_, i) => i !== cur)); setCur(Math.max(0, cur - 1)); }}>Delete page</button>
          <label className="small muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={readText} onChange={(e) => setReadText(e.target.checked)} /> Make text searchable
          </label>
          <button className="btn primary" onClick={save} disabled={!!busy}>Save {pages.length > 1 ? `${pages.length} pages` : ''}</button>
        </div>
      )}
      <div className="scan-pages">
        {pages.map((p, i) => (
          <button key={i} aria-pressed={i === cur} aria-label={`Page ${i + 1}`} onClick={() => setCur(i)}><img src={p.thumb} alt="" /></button>
        ))}
        <button className="add" aria-label="Add page" onClick={() => fileRef.current?.click()}><Icon name="plus" /></button>
      </div>
    </Sheet>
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
      const s = Math.min((box.width - 32) / page.src.width, (box.height - 32) / page.src.height);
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
    <div className="frame" ref={holder} style={{ width: disp.w, height: disp.h }}
      onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
      <canvas ref={canvas} />
      <svg viewBox={`0 0 ${disp.w} ${disp.h}`}>
        <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(240,165,64,.12)" stroke="#f0a540" strokeWidth="2" />
        {pts.map((p, i) => (
          <circle key={i} className="scan-handle" cx={p.x} cy={p.y} r={14} tabIndex={0} aria-label={['Top left', 'Top right', 'Bottom right', 'Bottom left'][i] + ' corner'}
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
