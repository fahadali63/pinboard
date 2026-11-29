import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { useStore } from '../../lib/store';
import { Icon } from '../Icon';
import { MenuButton, usePrompt, type MenuItem } from '../ui';
import { Media, Ink, MathAndTags } from './extensions';
import { InkPad } from './InkPad';
import { Scanner, type ScanResult } from './Scanner';
import { docToPlain, titleFrom, hashtags, textToNodes, notePreview } from '../../../shared/doc';
import type { Doc, DocNode, Note } from '../../../shared/types';
import type { InkAttrs } from './ink';
import { supabase, uploadFile, blobToBase64, api } from '../../lib/supabase';
import { startRecording, download } from '../../lib/device';
import { encryptNote, decryptNote, isUnlocked, unlock, createPassword } from '../../lib/crypto';
import { NOTE_COLORS, noteColor } from '../../lib/format';

type InkSession = { attrs: InkAttrs; save: (a: InkAttrs) => void; remove?: () => void; insertText?: (t: string) => void };

export function NoteEditor({ note }: { note: Note }) {
  const s = useStore();
  const [locked, setLocked] = useState(note.locked && !isUnlocked());
  const [unlockPw, setUnlockPw] = useState('');
  const [unlockErr, setUnlockErr] = useState(false);
  const [ready, setReady] = useState(false);
  const [ink, setInk] = useState<InkSession | null>(null);
  const [scanning, setScanning] = useState(false);
  const [rec, setRec] = useState<{ stop: () => Promise<Blob>; cancel: () => void; started: number } | null>(null);
  const [recTime, setRecTime] = useState(0);
  const prompt = usePrompt();
  const fileInput = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const lastSaved = useRef<string>('');
  const lastRemote = useRef<string>('');
  const noteRef = useRef(note);
  noteRef.current = note;

  const extensions = useMemo(() => [
    StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
    TaskList, TaskItem.configure({ nested: true }),
    Highlight, TableKit.configure({ table: { resizable: true } }),
    Placeholder.configure({ placeholder: ({ pos }) => (pos === 0 ? 'Title' : 'Write, or type 12 x 450 = to calculate') }),
    Media,
    Ink.configure({ onEdit: (attrs, save, remove) => setInk({ attrs, save, remove }) }),
    MathAndTags,
  ], []);

  const editor = useEditor({
    extensions,
    content: null,
    editable: false,
    editorProps: {
      attributes: { 'aria-label': 'Note body', spellcheck: 'true' },
      handleDrop: (_v, e) => { const f = (e as DragEvent).dataTransfer?.files; if (f?.length) { e.preventDefault(); attach([...f]); return true; } return false; },
      handlePaste: (_v, e) => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); attach([...f]); return true; } return false; },
    },
    onUpdate: ({ editor }) => scheduleSave(editor),
  }, [note.id]);

  // Load (and decrypt) content when the note opens or unlocks.
  useEffect(() => {
    if (!editor || locked) return;
    let live = true;
    setReady(false);
    (async () => {
      let doc: Doc | null;
      if (note.locked) {
        const { data } = await supabase.from('notes').select('cipher').eq('id', note.id).single();
        doc = data?.cipher ? (await decryptNote<{ content: Doc }>(data.cipher)).content : null;
      } else doc = await s.loadContent(note.id);
      if (!live) return;
      editor.commands.setContent(doc ?? '', { emitUpdate: false });
      lastRemote.current = JSON.stringify(doc ?? null);
      lastSaved.current = JSON.stringify(editor.getJSON());
      editor.setEditable(true);
      setReady(true);
      if (!docToPlain(doc).trim()) editor.commands.focus('end');
    })().catch((e) => s.toast(`Could not open note: ${(e as Error).message}`));
    return () => { live = false; };
  }, [editor, note.id, locked]);

  // Changes from Capture or another device show up live when you're not typing.
  const remote = s.contents[note.id];
  useEffect(() => {
    if (!editor || !ready || note.locked || remote === undefined) return;
    // The editor normalises documents (e.g. adds a trailing paragraph), so compare against
    // what the server last sent and what we last saved, never against raw editor output.
    const incoming = JSON.stringify(remote);
    if (incoming === lastRemote.current || incoming === lastSaved.current || editor.isFocused) return;
    lastRemote.current = incoming;
    editor.commands.setContent(remote ?? '', { emitUpdate: false });
    lastSaved.current = JSON.stringify(editor.getJSON());
  }, [remote, editor, ready]);

  // Capture → Scan / Draw / Record opens a fresh note straight into that tool.
  useEffect(() => {
    if (!ready || !s.pendingTool) return;
    const tool = s.pendingTool;
    s.clearPendingTool();
    if (tool === 'scan') setScanning(true);
    else if (tool === 'draw') newDrawing();
    else toggleRecording();
  }, [ready]);

  // Flush pending save when switching notes or closing.
  useEffect(() => () => { if (saveTimer.current) { clearTimeout(saveTimer.current); if (editor) flush(editor); } }, [editor]);

  function scheduleSave(ed: Editor) {
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => flush(ed), 500);
  }

  async function flush(ed: Editor) {
    saveTimer.current = undefined;
    const doc = ed.getJSON() as Doc;
    const json = JSON.stringify(doc);
    if (json === lastSaved.current) return;
    lastSaved.current = json;
    lastRemote.current = json;
    const plain = docToPlain(doc);
    const title = titleFrom(plain);
    if (noteRef.current.locked) {
      await s.saveNote(note.id, { title, cipher: await encryptNote({ content: doc, plain }) });
    } else {
      await s.saveNote(note.id, { content: doc, plain, title, labels: hashtags(plain), preview: notePreview(doc) });
    }
  }

  // ── Attachments ────────────────────────────────────────────────────
  async function attach(files: File[]) {
    if (!editor || !s.session) return;
    for (const f of files) {
      if (f.size > 50e6) { s.toast(`${f.name} is over 50 MB`); continue; }
      s.toast(`Uploading ${f.name}…`);
      try {
        const path = await uploadFile(s.session.user.id, f, f.name);
        const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : 'file';
        editor.chain().focus().insertContent({ type: 'media', attrs: { path, kind, name: f.name, mime: f.type, size: f.size } }).run();
        await supabase.from('attachments').insert({ user_id: s.session.user.id, note_id: note.id, kind, name: f.name, mime: f.type, size: f.size, path });
      } catch (e) { s.toast(`Upload failed: ${(e as Error).message}`); }
    }
  }

  async function onScan(r: ScanResult) {
    if (!editor || !s.session) return;
    const nodes: DocNode[] = [{ type: 'media', attrs: { path: r.pdfPath, kind: 'scan', name: r.name, mime: 'application/pdf', size: r.size, text: r.text, pages: r.pagePaths } }];
    editor.chain().focus().insertContent(nodes).run();
    await supabase.from('attachments').insert({ user_id: s.session.user.id, note_id: note.id, kind: 'scan', name: r.name, mime: 'application/pdf', size: r.size, path: r.pdfPath, text_content: r.text || null });
    s.toast(r.text ? 'Scan saved. Its text is searchable.' : 'Scan saved');
  }

  async function toggleRecording() {
    if (!editor || !s.session) return;
    if (!rec) {
      try {
        const r = await startRecording();
        setRec(r);
        const t = setInterval(() => setRecTime(Math.round((Date.now() - r.started) / 1000)), 500);
        (r as { timer?: number }).timer = t as unknown as number;
      } catch { s.toast('Microphone access was blocked.'); }
      return;
    }
    clearInterval((rec as { timer?: number }).timer);
    const blob = await rec.stop();
    setRec(null); setRecTime(0);
    const name = `Recording ${new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`;
    try {
      const path = await uploadFile(s.session.user.id, blob, name, 'audio');
      let text = '';
      if (blob.size < 4.2e6) {
        try { text = (await api<{ text: string }>('/api/vision', { mode: 'transcribe', data: await blobToBase64(blob), mime: blob.type })).text; }
        catch { /* the Transcribe button on the block can retry */ }
      }
      editor.chain().focus().insertContent({ type: 'media', attrs: { path, kind: 'audio', name, mime: blob.type, size: blob.size, text } }).run();
      await supabase.from('attachments').insert({ user_id: s.session.user.id, note_id: note.id, kind: 'audio', name, mime: blob.type, size: blob.size, path, text_content: text || null });
    } catch (e) { s.toast(`Saving the recording failed: ${(e as Error).message}`); }
  }

  function newDrawing() {
    if (!editor) return;
    const w = 800;
    setInk({
      attrs: { strokes: [], w, h: 520, paper: note.paper || 'plain' },
      save: (a) => { if (a.strokes.length) editor.chain().focus().insertContent({ type: 'ink', attrs: a }).run(); },
    });
  }

  // ── Locking ────────────────────────────────────────────────────────
  async function ensureKey(): Promise<boolean> {
    const check = s.profile?.settings.lockCheck;
    if (isUnlocked()) return true;
    if (!check) {
      const p1 = await prompt.ask('Create a notes password', '', { secret: true, placeholder: 'Used for all locked notes' });
      if (!p1) return false;
      const p2 = await prompt.ask('Enter it again', '', { secret: true });
      if (p1 !== p2) { s.toast("Passwords didn't match"); return false; }
      await s.updateSettings({ lockCheck: await createPassword(p1) });
      s.toast("Password set. There's no way to recover it, so keep it safe.");
      return true;
    }
    const p = await prompt.ask('Enter notes password', '', { secret: true });
    if (!p) return false;
    if (await unlock(p, check)) return true;
    s.toast('Wrong password');
    return false;
  }

  async function lockNote() {
    if (!editor || !(await ensureKey())) return;
    const doc = editor.getJSON() as Doc;
    await s.saveNote(note.id, { locked: true, cipher: await encryptNote({ content: doc, plain: docToPlain(doc) }), content: null, plain: '', labels: [], preview: null });
    s.toast('Note locked');
  }
  async function removeLock() {
    if (!editor || !(await ensureKey())) return;
    const doc = editor.getJSON() as Doc;
    const plain = docToPlain(doc);
    await s.saveNote(note.id, { locked: false, cipher: null, content: doc, plain, labels: hashtags(plain), preview: notePreview(doc) });
  }

  function exportMarkdown() {
    if (!editor) return;
    download(new Blob([toMarkdown(editor.getJSON() as Doc)], { type: 'text/markdown' }), `${note.title || 'Note'}.md`);
  }

  if (locked) {
    const check = s.profile?.settings.lockCheck;
    return (
      <div className="locked-page">
        <div className="locked-head">
          <button className="icon-btn" aria-label="Back" onClick={() => s.openNote(null)}><Icon name="left" /></button>
          <h1>{note.title || 'Locked note'}</h1>
        </div>
        <form className="locked-body" onSubmit={async (ev) => {
          ev.preventDefault();
          if (!check) { if (await ensureKey()) setLocked(false); return; }
          const ok = await unlock(unlockPw, check);
          if (ok) { setUnlockPw(''); setLocked(false); } else { setUnlockErr(true); s.toast('Wrong password'); }
        }}>
          <span className="lock-badge" aria-hidden="true"><Icon name="lock" size={24} /></span>
          <h2>This note is locked</h2>
          <p>Enter your notes password. It never leaves this device.</p>
          {check && <>
            <label className="sr-only" htmlFor="unlock-pw">Notes password</label>
            <input id="unlock-pw" className={`input big ${unlockErr ? 'invalid' : ''}`} type="password" autoComplete="current-password" autoFocus value={unlockPw} onChange={(ev) => { setUnlockPw(ev.target.value); setUnlockErr(false); }} />
          </>}
          <button className="btn primary big" type="submit" disabled={!!check && !unlockPw}>Unlock</button>
        </form>
        {prompt.node}
      </div>
    );
  }

  const e = editor;
  const active = (n: string, a?: Record<string, unknown>) => !!e?.isActive(n, a);
  const T = ({ icon, label, on, run, pressed }: { icon: Parameters<typeof Icon>[0]['name']; label: string; on?: boolean; run: () => void; pressed?: boolean }) => (
    <button className="icon-btn" aria-label={label} title={label} aria-pressed={pressed ?? on} onMouseDown={(ev) => ev.preventDefault()} onClick={run} disabled={!ready}><Icon name={icon} /></button>
  );
  const folders = s.folders;

  const moreItems = (): MenuItem[] => [
    { label: note.pinned ? 'Unpin' : 'Pin', icon: 'pin', run: () => s.saveNote(note.id, { pinned: !note.pinned }) },
    { label: note.locked ? 'Remove lock' : 'Lock note', icon: note.locked ? 'unlock' : 'lock', run: () => (note.locked ? removeLock() : lockNote()) },
    { label: 'Remind me about this', icon: 'bell', run: async () => {
      const r = await s.createReminder({ title: note.title || 'Note', note_id: note.id, due_at: tomorrowAt9() });
      if (r) s.openReminder(r.id);
    } },
    { sep: true },
    { custom: (
      <div className="swatches" role="group" aria-label="Note colour">
        <button aria-label="No colour" aria-pressed={!note.color} onClick={() => s.saveNote(note.id, { color: null })} style={{ background: 'var(--surface-raised)' }} />
        {NOTE_COLORS.map((k) => (
          <button key={k} aria-label={`${k[0].toUpperCase()}${k.slice(1)}`} aria-pressed={note.color === k} onClick={() => s.saveNote(note.id, { color: k })} style={{ background: noteColor(k)! }} />
        ))}
      </div>
    ) },
    ...(['plain', 'lined', 'grid', 'dotted'] as const).map((p) => ({ label: `${p[0].toUpperCase()}${p.slice(1)} paper`, run: () => s.saveNote(note.id, { paper: p }), checked: (note.paper || 'plain') === p })),
    { sep: true },
    ...folders.map((f) => ({ label: `Move to ${f.name}`, icon: 'folder' as const, run: () => s.saveNote(note.id, { folder_id: f.id }), checked: note.folder_id === f.id })),
    { sep: true },
    { label: note.archived ? 'Unarchive' : 'Archive', icon: 'archive', run: () => { s.saveNote(note.id, { archived: !note.archived }); s.openNote(null); } },
    { label: 'Export as Markdown', icon: 'download', run: exportMarkdown },
    { label: 'Print or save as PDF', icon: 'share', run: () => window.print() },
    { label: 'Delete note', icon: 'trash', danger: true, run: () => s.trashNote(note.id) },
  ];

  const style = (): MenuItem[] => [
    { label: 'Title', run: () => e?.chain().focus().toggleHeading({ level: 1 }).run(), checked: active('heading', { level: 1 }) },
    { label: 'Heading', run: () => e?.chain().focus().toggleHeading({ level: 2 }).run(), checked: active('heading', { level: 2 }) },
    { label: 'Subheading', run: () => e?.chain().focus().toggleHeading({ level: 3 }).run(), checked: active('heading', { level: 3 }) },
    { label: 'Body', run: () => e?.chain().focus().setParagraph().run(), checked: active('paragraph') },
    { label: 'Monostyled', run: () => e?.chain().focus().toggleCodeBlock().run(), checked: active('codeBlock') },
    { label: 'Block quote', run: () => e?.chain().focus().toggleBlockquote().run(), checked: active('blockquote') },
    { sep: true },
    { label: 'Bold', run: () => e?.chain().focus().toggleBold().run(), checked: active('bold') },
    { label: 'Italic', run: () => e?.chain().focus().toggleItalic().run(), checked: active('italic') },
    { label: 'Underline', run: () => e?.chain().focus().toggleUnderline().run(), checked: active('underline') },
    { label: 'Strikethrough', run: () => e?.chain().focus().toggleStrike().run(), checked: active('strike') },
    { label: 'Highlight', run: () => e?.chain().focus().toggleHighlight().run(), checked: active('highlight') },
    { label: 'Divider line', run: () => e?.chain().focus().setHorizontalRule().run() },
  ];

  const table = (): MenuItem[] => active('table') ? [
    { label: 'Add row below', run: () => e?.chain().focus().addRowAfter().run() },
    { label: 'Add column right', run: () => e?.chain().focus().addColumnAfter().run() },
    { label: 'Delete row', run: () => e?.chain().focus().deleteRow().run() },
    { label: 'Delete column', run: () => e?.chain().focus().deleteColumn().run() },
    { label: 'Toggle header row', run: () => e?.chain().focus().toggleHeaderRow().run() },
    { sep: true },
    { label: 'Delete table', danger: true, run: () => e?.chain().focus().deleteTable().run() },
  ] : [
    { label: 'Insert 3 × 3 table', icon: 'table', run: () => e?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  ];

  const attachMenu: MenuItem[] = [
    { label: 'Scan documents', icon: 'scan', run: () => setScanning(true) },
    { label: 'Photo or file', icon: 'clip', run: () => fileInput.current?.click() },
  ];

  return (
    <>
      <div className="editor-bar" role="toolbar" aria-label="Note tools">
        <button className="icon-btn back" aria-label="Back to notes" onClick={() => s.openNote(null)}><Icon name="left" /></button>
        <MenuButton label="Text style" icon="text" items={style} />
        <T icon="checklist" label="Checklist" on={active('taskList')} run={() => e?.chain().focus().toggleTaskList().run()} />
        <T icon="bullets" label="Bulleted list" on={active('bulletList')} run={() => e?.chain().focus().toggleBulletList().run()} />
        <T icon="numbers" label="Numbered list" on={active('orderedList')} run={() => e?.chain().focus().toggleOrderedList().run()} />
        <MenuButton label="Table" icon="table" items={table} />
        <span className="sep" />
        <MenuButton label="Attach" icon="clip" items={attachMenu} />
        <T icon="scan" label="Scan documents" run={() => setScanning(true)} />
        <T icon="pen" label="Draw or handwrite" run={newDrawing} />
        <button className="icon-btn" style={rec ? { color: 'var(--danger)' } : undefined} aria-label={rec ? 'Stop recording' : 'Record audio'} title={rec ? 'Stop recording' : 'Record audio'} onClick={toggleRecording} disabled={!ready}>
          <Icon name={rec ? 'stop' : 'mic'} />
        </button>
        {rec && <span className="small" style={{ color: 'var(--danger)', fontVariantNumeric: 'tabular-nums' }}>{Math.floor(recTime / 60)}:{String(recTime % 60).padStart(2, '0')}</span>}
        <span className="spacer" />
        {note.locked && <span className="small muted" style={{ display: 'flex', gap: 4, alignItems: 'center' }}><Icon name="lock" size={16} /> Locked</span>}
        <T icon="bell" label="Remind me" run={async () => { const r = await s.createReminder({ title: note.title || 'Note', note_id: note.id, due_at: tomorrowAt9() }); if (r) s.openReminder(r.id); }} pressed={false} />
        <MenuButton label="More" items={moreItems} />
        <button className="icon-btn" aria-label="New note" title="New note" onClick={async () => { const n = await s.createNote(); if (n) s.openNote(n.id); }}><Icon name="compose" /></button>
      </div>
      <input ref={fileInput} type="file" multiple hidden onChange={(ev) => { if (ev.target.files) attach([...ev.target.files]); ev.target.value = ''; }} />
      <div className={`editor-scroll paper-${note.paper || 'plain'}`} style={noteColor(note.color) ? { background: noteColor(note.color)! } : undefined}>
        <div className="editor-meta">{new Date(note.updated_at).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}</div>
        <EditorContent editor={editor} />
      </div>
      {ink && <InkPad initial={ink.attrs} onSave={ink.save} onDelete={ink.remove} onClose={() => setInk(null)}
        onInsertText={(t) => editor?.chain().focus('end').insertContent(textToNodes(t)).run()} />}
      {scanning && <Scanner onDone={onScan} onClose={() => setScanning(false)} />}
      {prompt.node}
    </>
  );
}

export function tomorrowAt9() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

function toMarkdown(doc: Doc): string {
  const inline = (n: DocNode): string => {
    if (n.type === 'text') {
      let t = n.text ?? '';
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') t = `**${t}**`;
        else if (m.type === 'italic') t = `*${t}*`;
        else if (m.type === 'strike') t = `~~${t}~~`;
        else if (m.type === 'code') t = `\`${t}\``;
        else if (m.type === 'link') t = `[${t}](${m.attrs?.href})`;
      }
      return t;
    }
    if (n.type === 'hardBreak') return '  \n';
    return (n.content ?? []).map(inline).join('');
  };
  const block = (n: DocNode, depth = 0): string => {
    const pad = '  '.repeat(depth);
    switch (n.type) {
      case 'heading': return `${'#'.repeat(Number(n.attrs?.level ?? 1))} ${inline(n)}`;
      case 'paragraph': return inline(n);
      case 'bulletList': return (n.content ?? []).map((li) => `${pad}- ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'orderedList': return (n.content ?? []).map((li, i) => `${pad}${i + 1}. ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'taskList': return (n.content ?? []).map((li) => `${pad}- [${li.attrs?.checked ? 'x' : ' '}] ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'blockquote': return (n.content ?? []).map((c) => `> ${block(c)}`).join('\n');
      case 'codeBlock': return `\`\`\`\n${inline(n)}\n\`\`\``;
      case 'horizontalRule': return '---';
      case 'table': {
        const rows = (n.content ?? []).map((r) => `| ${(r.content ?? []).map((c) => (c.content ?? []).map(inline).join(' ')).join(' | ')} |`);
        if (rows.length) rows.splice(1, 0, `|${' --- |'.repeat((n.content?.[0]?.content ?? []).length)}`);
        return rows.join('\n');
      }
      case 'media': return `[${n.attrs?.name || 'Attachment'}]${n.attrs?.text ? `\n\n${n.attrs.text}` : ''}`;
      case 'ink': return `[Drawing]${n.attrs?.text ? `\n\n${n.attrs.text}` : ''}`;
      default: return (n.content ?? []).map((c) => block(c, depth)).join('\n');
    }
  };
  return (doc.content ?? []).map((n) => block(n)).join('\n\n') + '\n';
}
