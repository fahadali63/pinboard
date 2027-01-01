import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Highlight from '@tiptap/extension-highlight';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import type { Doc, Note } from '../../../shared/types';
import { docToPlain, hashtags, notePreview, textToNodes, titleFrom } from '../../../shared/doc';
import { api, blobToBase64, MAX_READ } from '../../lib/api';
import { back, go, liveNotes, newNote, purgeNote, saveNote, setState, state, toast, trashNotes, useStore } from '../../lib/store';
import { MAX_FILE, saveFile } from '../../lib/files';
import { decryptNote, encryptNote, isUnlocked, unlock } from '../../lib/crypto';
import { download, shareText, startRecording } from '../../lib/device';
import { deviceWord } from '../../lib/platform';
import { toMarkdown } from '../../../shared/markdown';
import { fmtSize, noteStamp, PAPERS, snippet } from '../../lib/format';
import { Empty, Head, Icon, IB, Link, Seg, Sheet, Switch, openMenu, useWide, confirm, Row, urdu, type MenuItem } from '../ui';
import { Picture, type IconName } from '../art';
import { slipOf } from '../Board';
import { Media, Ink, MathAndTags } from './extensions';
import { InkPad } from './InkPad';
import { Scanner, type ScanResult } from './Scanner';
import type { InkAttrs } from './ink';
import { ensureKey, openWithFinger, remindAbout } from './helpers';
import { bio } from '../../lib/native';
import { noteKind } from '../../lib/organize';
import { kindOf } from '../../../shared/kinds';
import { openKinds } from '../Kinds';

export function NotePage({ id }: { id: string }) {
  const note = useStore((s) => s.notes.find((n) => n.id === id));
  const wide = useWide();
  if (!note) return <Missing />;
  const ed = <NoteEditor key={id} note={note} wide={wide} />;
  return wide ? <div className="split"><NotesNav id={id} />{ed}</div> : ed;
}

function Missing() {
  return <div className="page bare"><div className="in"><Empty big icon="search" title="That note isn't here"><p>It may have been deleted, or the link is from another account.</p><button className="btn ink" onClick={() => go('board')}>Back to Board</button><button className="btn" onClick={() => go('board/trash')}>Look in Recently deleted</button></Empty></div></div>;
}

function NotesNav({ id }: { id: string }) {
  const notes = useStore((s) => s.notes);
  const [pins, setPins] = useState(false);
  const cur = notes.find((n) => n.id === id);
  const list = cur?.trashed_at ? notes.filter((n) => n.trashed_at) : cur?.archived ? notes.filter((n) => n.archived && !n.trashed_at) : liveNotes(notes), pinned = list.filter((n) => n.pinned);
  return (
    <nav className="nav2" aria-label="Notes">
      <div className="sect"><div className="row"><IB icon="chevron-left" label="Back to Board" onClick={() => go('board')} /><h2 className="h-t">{cur?.trashed_at ? 'Deleted' : cur?.archived ? 'Archive' : 'Notes'}</h2></div><IB icon="plus" label="New note" onClick={newNote} /></div>
      {!!pinned.length && <div className="chips" role="group" aria-label="Show"><button className="chip" aria-pressed={!pins} onClick={() => setPins(false)}>All<span className="n">{list.length}</span></button><button className="chip" aria-pressed={pins} onClick={() => setPins(true)}>Pinned<span className="n">{pinned.length}</span></button></div>}
      <ul className="group">{(pins && pinned.length ? pinned : list).map((n) => { const slip = slipOf(n); return <li key={n.id}><a href={`#/note/${n.id}`} aria-current={n.id === id ? 'page' : undefined} className="item" onClick={(e) => { e.preventDefault(); go(`note/${n.id}`, { replace: true }); }}><span className={`tile paper-${slip === 'white' ? 'none' : slip}`}><Icon name={n.locked ? 'lock' : (kindOf(noteKind(n))?.icon as IconName) ?? 'doc'} size={21} /></span><span className="tx"><b lang={urdu(n.title)}>{n.title || 'Untitled'}</b><span className="ell">{n.locked ? 'Locked' : snippet(n.plain) || noteStamp(n.updated_at)}</span></span>{n.pinned && <Icon name="pin" size={17} />}</a></li>; })}</ul>
    </nav>
  );
}

type InkSession = { attrs: InkAttrs; save: (a: InkAttrs) => void; remove?: () => void };
type Rec = Awaited<ReturnType<typeof startRecording>>;

export function NoteEditor({ note, wide }: { note: Note; wide: boolean }) {
  const [locked, setLocked] = useState(note.locked && !isUnlocked());
  const [ready, setReady] = useState(false);
  const [ink, setInk] = useState<InkSession | null>(null);
  const [scanning, setScanning] = useState(false);
  const [options, setOptions] = useState(false);
  const [rec, setRec] = useState<Rec | null>(null);
  const [secs, setSecs] = useState(0);
  const files = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saved = useRef('');
  const ref = useRef(note); ref.current = note;
  const attachRef = useRef<(f: File[]) => void>(() => undefined);
  const dead = !!note.trashed_at;

  const extensions = useMemo(() => [
    StarterKit.configure({ link: { openOnClick: true, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } } }),
    TaskList, TaskItem.configure({ nested: true }), Highlight, TableKit.configure({ table: { resizable: true } }),
    Placeholder.configure({ placeholder: ({ pos }) => (pos === 0 ? 'Title' : 'Write something, or type 12 x 450 =') }),
    Media, Ink.configure({ onEdit: (attrs, save, remove) => setInk({ attrs, save, remove }) }), MathAndTags,
  ], []);
  const editor = useEditor({
    extensions, content: '', editable: false,
    editorProps: {
      attributes: { 'aria-label': 'Note', spellcheck: 'true' },
      handleDrop: (_v, e) => { const f = (e as DragEvent).dataTransfer?.files; if (f?.length) { e.preventDefault(); attachRef.current([...f]); return true; } return false; },
      handlePaste: (_v, e) => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); attachRef.current([...f]); return true; } return false; },
    },
    onUpdate: ({ editor: ed }) => { clearTimeout(timer.current); timer.current = setTimeout(() => void flush(ed), 450); },
  }, [note.id]);

  // Show the note; keep up with changes from Capture or another device while the person isn't typing.
  const source = note.locked ? note.cipher : note.content;
  useEffect(() => {
    if (!editor || locked) return;
    let live = true;
    (async () => {
      const doc = note.locked ? (note.cipher ? (await decryptNote<{ content: Doc }>(note.cipher)).content : null) : note.content;
      if (!live || editor.isDestroyed || timer.current || (ready && editor.isFocused)) return;
      const json = JSON.stringify(doc);
      if (ready && json === saved.current) return;
      // A blank note starts on its title line.
      const blank = !docToPlain(doc).trim() && !note.files?.length && !note.preview?.ink;
      editor.commands.setContent(blank ? { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] } : doc!, { emitUpdate: false });
      saved.current = JSON.stringify(editor.getJSON());
      if (ready) return;
      editor.setEditable(!dead);
      setReady(true);
      if (!docToPlain(doc).trim() && !state().tool && !dead) editor.commands.focus('end');
    })().catch((e) => toast(`Couldn't open this note. ${(e as Error).message}`));
    return () => { live = false; };
  }, [editor, source, locked]);

  async function flush(ed: Editor) {
    timer.current = undefined;
    const doc = ed.getJSON() as Doc;
    const json = JSON.stringify(doc);
    const n = ref.current;
    if (json === saved.current || !state().notes.some((x) => x.id === n.id)) return;
    saved.current = json;
    const plain = docToPlain(doc);
    const found: string[] = [];
    ed.state.doc.descendants((x) => { if (x.type.name === 'media') found.push(x.attrs.path, ...(x.attrs.pages ?? [])); });
    const filesNow = [...new Set([...(n.files ?? []), ...found])].filter(Boolean);
    const rest = { title: titleFrom(plain), files: filesNow };
    if (n.locked) saveNote(n.id, { ...rest, cipher: await encryptNote({ content: doc, plain }) });
    else saveNote(n.id, { ...rest, content: doc, plain, labels: hashtags(plain), preview: notePreview(doc) });
  }
  // Save what is left when leaving, and drop notes that never got any content.
  useEffect(() => {
    const now = () => { if (timer.current && editor) { clearTimeout(timer.current); void flush(editor); } };
    addEventListener('pagehide', now); addEventListener('visibilitychange', now);
    return () => {
      removeEventListener('pagehide', now); removeEventListener('visibilitychange', now);
      now();
      setTimeout(() => { const n = state().notes.find((x) => x.id === note.id); if (n && !n.locked && !n.title && !n.plain.trim() && !n.files?.length && !n.preview?.ink && !n.trashed_at && state().route.path[1] !== n.id) purgeNote(n.id); }, 50);
    };
  }, [editor]);

  // Capture's Scan, Draw and Record open a new note straight into that tool.
  useEffect(() => {
    const t = state().tool;
    if (!ready || !t) return;
    setState({ tool: null });
    if (t === 'scan') setScanning(true); else if (t === 'draw') draw(); else void record();
  }, [ready]);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs(Math.round((Date.now() - rec.started) / 1000)), 500); return () => clearInterval(t); }, [rec]);
  const recRef = useRef<Rec | null>(null); recRef.current = rec;
  useEffect(() => () => recRef.current?.cancel(), []);

  const insert = (c: Parameters<Editor['commands']['insertContent']>[0]) => {
    const ed = editor!;
    // A picture never replaces the title line.
    if (ed.isEmpty) ed.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] });
    ed.chain().focus('end').insertContent(c).run();
  };
  attachRef.current = (list) => void attach(list);
  async function attach(list: File[]) {
    if (note.locked) { toast('Remove the lock to add files. Files are not covered by the notes password.'); return; }
    for (const f of list) {
      if (f.size > MAX_FILE) { toast(`${f.name} is ${fmtSize(f.size)}. Files can be up to 25 MB.`); continue; }
      const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : 'file';
      try { const x = await saveFile(f, f.name, kind); insert({ type: 'media', attrs: { path: x.id, kind, name: f.name, mime: x.mime, size: f.size } }); }
      catch (e) { toast((e as Error).message); }
    }
  }
  function onScan(r: ScanResult) {
    if (!editor!.getText().trim()) editor!.commands.setContent(textToNodes(r.name.replace(/\.pdf$/, '')) as never);
    insert({ type: 'media', attrs: { path: r.pdf, kind: 'scan', name: r.name, mime: 'application/pdf', size: r.size, text: r.text, pages: r.pages } });
    toast(r.text ? 'Scan saved. You can search for its words.' : 'Scan saved.', undefined, 'check');
  }
  async function record() {
    if (!rec) { try { setSecs(0); setRec(await startRecording()); } catch { toast('Allow the microphone for Pinboard to record.'); } return; }
    const blob = await rec.stop();
    setRec(null);
    const name = `Recording ${new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`;
    try {
      const x = await saveFile(blob, name, 'audio');
      let text = '';
      const s = state();
      if (s.config?.ai && s.session && s.online && blob.size <= MAX_READ) text = await api<{ text: string }>('/api/vision', { mode: 'transcribe', data: await blobToBase64(blob), mime: blob.type }).then((o) => o.text).catch(() => '');
      insert({ type: 'media', attrs: { path: x.id, kind: 'audio', name, mime: x.mime, size: blob.size, text } });
    } catch (e) { toast((e as Error).message); }
  }
  const draw = () => setInk({ attrs: { strokes: [], w: 800, h: 520, paper: note.paper || 'plain' }, save: (a) => { if (a.strokes.length) insert({ type: 'ink', attrs: a }); } });

  async function lock() {
    if (!editor) return;
    if (ref.current.files?.length && !(await confirm({ title: 'Lock this note?', text: 'Its words and drawings will be encrypted. Photos, scans and recordings in it are not.', ok: 'Lock' }))) return;
    if (!(await ensureKey())) return;
    clearTimeout(timer.current); timer.current = undefined;
    const doc = editor.getJSON() as Doc;
    saveNote(note.id, { locked: true, cipher: await encryptNote({ content: doc, plain: docToPlain(doc) }), content: null, plain: '', labels: [], preview: null });
    toast('Locked. Only the title can be seen.', undefined, 'check');
  }
  async function removeLock() {
    if (!editor || !(await ensureKey())) return;
    const doc = editor.getJSON() as Doc, plain = docToPlain(doc);
    saveNote(note.id, { locked: false, cipher: null, content: doc, plain, labels: hashtags(plain), preview: notePreview(doc) });
  }

  if (locked) return <Locked note={note} wide={wide} onOpen={() => setLocked(false)} />;
  const leave = () => back(note.archived ? 'board/archive' : 'board');
  const tools = editor && <Tools editor={editor} rec={!!rec} secs={secs} onRecord={record} onDraw={draw} onScan={() => setScanning(true)} onFile={() => files.current?.click()} wide={wide} />;
  return (
    <section className="ed" aria-label={note.title || 'New note'}>
      <div className="bar">
        {!wide && <IB icon="chevron-left" label="Back" onClick={leave} />}
        {wide ? <>{!dead && tools}<span className="grow" /></> : <span className="grow" />}
        {dead ? <><button className="btn ink sm" onClick={() => { saveNote(note.id, { trashed_at: null }, true); toast('Note restored.', undefined, 'check'); }}>Restore</button></> : <>
          {!wide && <IB icon="undo" label="Undo" onClick={() => editor?.chain().focus().undo().run()} />}
          <IB icon="pin" label={note.pinned ? 'Unpin' : 'Pin to the top'} on={note.pinned} onClick={() => saveNote(note.id, { pinned: !note.pinned }, true)} />
          {wide && <IB icon="bell" label="Remind me about this" onClick={() => remindAbout(note)} />}
          <IB icon="more" label="Note options" onClick={() => setOptions(true)} />
        </>}
      </div>
      <div className={`sheetpaper rule-${note.paper || 'plain'}`} onClick={(e) => { if (e.target === e.currentTarget && !dead) editor?.commands.focus('end'); }}>
        <div className="about">{note.locked ? <span className="tag"><Icon name="lock" size={12} />Locked</span> : <button className="tag" disabled={dead} aria-label={`${kindOf(noteKind(note))?.label ?? 'Note'}. Change what this is about`} onClick={() => openKinds(note)}>{kindOf(noteKind(note))?.label ?? 'Note'}</button>}{note.pinned && <span className="tag pin">Pinned</span>}<span>Edited {noteStamp(note.updated_at)}</span></div>
        <EditorContent editor={editor} />
      </div>
      {!wide && !dead && tools}
      <input ref={files} type="file" multiple hidden onChange={(e) => { if (e.target.files) void attach([...e.target.files]); e.target.value = ''; }} />
      {ink && <InkPad initial={ink.attrs} onSave={ink.save} onDelete={ink.remove} onClose={() => setInk(null)} onInsertText={(t) => insert(textToNodes(t) as never)} />}
      {scanning && <Scanner onDone={onScan} onClose={() => setScanning(false)} />}
      {options && <Options note={note} onClose={() => setOptions(false)} onLock={() => (note.locked ? removeLock() : lock())} doc={() => editor!.getJSON() as Doc} leave={leave} />}
    </section>
  );
}

function Tools({ editor: e, rec, secs, onRecord, onDraw, onScan, onFile, wide }: { editor: Editor; rec: boolean; secs: number; onRecord: () => void; onDraw: () => void; onScan: () => void; onFile: () => void; wide: boolean }) {
  const on = useEditorState({ editor: e, selector: ({ editor: x }) => ({ task: x.isActive('taskList'), bullet: x.isActive('bulletList'), table: x.isActive('table') }) });
  const is = (n: string, a?: Record<string, unknown>) => e.isActive(n, a);
  const c = () => e.chain().focus();
  const text = (): MenuItem[] => [
    { label: 'Title', run: () => c().toggleHeading({ level: 1 }).run(), checked: is('heading', { level: 1 }) },
    { label: 'Heading', run: () => c().toggleHeading({ level: 2 }).run(), checked: is('heading', { level: 2 }) },
    { label: 'Subheading', run: () => c().toggleHeading({ level: 3 }).run(), checked: is('heading', { level: 3 }) },
    { label: 'Body', run: () => c().setParagraph().run(), checked: is('paragraph') }, 'line',
    { label: 'Bold', run: () => c().toggleBold().run(), checked: is('bold') }, { label: 'Italic', run: () => c().toggleItalic().run(), checked: is('italic') },
    { label: 'Underline', run: () => c().toggleUnderline().run(), checked: is('underline') }, { label: 'Strikethrough', run: () => c().toggleStrike().run(), checked: is('strike') },
    { label: 'Highlight', run: () => c().toggleHighlight().run(), checked: is('highlight') }, 'line',
    { label: 'Numbered list', run: () => c().toggleOrderedList().run(), checked: is('orderedList') }, { label: 'Quote', run: () => c().toggleBlockquote().run(), checked: is('blockquote') },
    { label: 'Fixed-width text', run: () => c().toggleCodeBlock().run(), checked: is('codeBlock') }, { label: 'Line', run: () => c().setHorizontalRule().run() },
  ];
  const table = (): MenuItem[] => [
    { label: 'Add row', run: () => c().addRowAfter().run() }, { label: 'Add column', run: () => c().addColumnAfter().run() }, { label: 'Delete row', run: () => c().deleteRow().run() }, { label: 'Delete column', run: () => c().deleteColumn().run() }, 'line', { label: 'Delete table', danger: true, run: () => c().deleteTable().run() },
  ];
  return (
    <div className="tools" role="toolbar" aria-label="Note tools" onMouseDown={(ev) => ev.preventDefault()}>
      <IB icon="type" label="Text style" onClick={(ev) => openMenu({ x: ev.currentTarget.getBoundingClientRect().left + 230, y: ev.currentTarget.getBoundingClientRect().bottom + 6 }, text())} />
      <IB icon="checklist" label="Checklist" on={on?.task} onClick={() => c().toggleTaskList().run()} />
      <IB icon="list" label="List" on={on?.bullet} onClick={() => c().toggleBulletList().run()} />
      <IB icon="table" label="Table" on={on?.table} onClick={(ev) => (on?.table ? openMenu(ev, table()) : c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())} />
      <IB icon="image" label="Photo or file" onClick={onFile} />
      <IB icon="scan" label="Scan a page" onClick={onScan} />
      <IB icon="draw" label="Draw or write by hand" onClick={onDraw} />
      {rec ? <button className="chip sm" style={{ background: 'var(--pin)', color: 'var(--on-pin)', boxShadow: 'none' }} onClick={onRecord}><Icon name="stop" size={16} />{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</button> : <IB icon="mic" label="Record sound" onClick={onRecord} />}
      {!wide && !rec && <IB icon="check" label="Hide keyboard" onClick={() => e.commands.blur()} />}
    </div>
  );
}

const COLOR_NAMES: Record<string, string> = { white: 'White', yellow: 'Butter', green: 'Sage', blue: 'Mist', peach: 'Pink', lilac: 'Lilac', sand: 'Stone' };
function Options({ note, onClose, onLock, doc, leave }: { note: Note; onClose: () => void; onLock: () => void; doc: () => Doc; leave: () => void }) {
  const folders = useStore((s) => s.folders);
  const folder = folders.find((f) => f.id === note.folder_id);
  const then = (fn: () => void) => () => { onClose(); fn(); };
  return (
    <Sheet title="This note" onClose={onClose} className="small">
      <Head title="Colour" /><div className="papers" role="group" aria-label="Colour">{PAPERS.map((p) => <button key={p} className={`paper-${p}`} aria-pressed={slipOf(note) === p} aria-label={COLOR_NAMES[p]} onClick={() => saveNote(note.id, { color: p }, true)} />)}</div>
      <Seg label="Paper" value={note.paper || 'plain'} set={(p) => saveNote(note.id, { paper: p }, true)} options={(['plain', 'lined', 'grid', 'dotted'] as const).map((p) => ({ v: p, l: p[0].toUpperCase() + p.slice(1) }))} />
      <div className="group">
        <Row icon="bell" title="Remind me about this" onClick={then(() => remindAbout(note))} />
        {!note.locked && <Row icon="tag" title="What is this about?" value={kindOf(noteKind(note))?.label ?? 'Not sorted'} onClick={then(() => openKinds(note))} />}
        <Row icon="folder" title="Folder" value={folder?.name ?? 'None'} onClick={() => openMenu({ x: innerWidth, y: innerHeight / 3 }, [{ label: 'No folder', checked: !folder, run: () => saveNote(note.id, { folder_id: null }, true) }, ...folders.map((f): MenuItem => ({ label: f.name, icon: 'folder', checked: f.id === note.folder_id, run: () => saveNote(note.id, { folder_id: f.id }, true) }))])} />
        <div className="item"><Icon name="lock" size={22} /><span className="tx"><b>Lock with password</b><span>Only you can open it</span></span><Switch on={note.locked} set={then(onLock)} label="Lock with password" /></div>
      </div>
      <div className="group">
        <Row icon="share" title="Share as text" onClick={then(async () => { if (await shareText(note.title, docToPlain(doc())) === 'copied') toast('Copied. Paste it anywhere.', undefined, 'check'); })} />
        <Row icon="download" title="Save as Markdown" onClick={then(() => void download(new Blob([toMarkdown(doc())], { type: 'text/markdown' }), `${note.title || 'Note'}.md`))} />
        {deviceWord === 'computer' && <Row icon="doc" title="Print or save as PDF" onClick={then(() => setTimeout(() => print(), 300))} />}
        <Row icon="archive" title={note.archived ? 'Move back to Board' : 'Archive'} onClick={then(() => { saveNote(note.id, { archived: !note.archived, pinned: false }, true); toast(note.archived ? 'Back on your Board.' : 'Archived.', { label: 'Undo', run: () => saveNote(note.id, { archived: note.archived }, true) }); leave(); })} />
      </div>
      <div className="group"><Row icon="trash" title="Delete" sub="You can get it back for 30 days" bad end={<></>} onClick={then(() => { leave(); trashNotes([note.id]); })} /></div>
    </Sheet>
  );
}

function Locked({ note, wide, onOpen }: { note: Note; wide: boolean; onOpen: () => void }) {
  const check = useStore((s) => s.profile.settings.lockCheck);
  const [pw, setPw] = useState('');
  const [tries, setTries] = useState(3);
  const [wait, setWait] = useState(0);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const [finger, setFinger] = useState(false);
  const touch = async () => { if (await openWithFinger()) onOpen(); };
  useEffect(() => { void bio.state().then((b) => { setFinger(b.saved); if (b.saved) void touch(); }); }, []);
  async function submit() {
    if (!check || busy || wait) return;
    setBusy(true);
    const ok = await unlock(pw, check);
    setBusy(false);
    if (ok) return onOpen();
    setBad(true); setPw('');
    if (tries <= 1) { setWait(20); setTries(3); } else setTries(tries - 1);
  }
  const name = note.title || 'This note';
  return (
    <section className="ed" style={{ background: wide ? undefined : 'var(--canvas)' }}>
      <div className="bar">{!wide && <IB icon="chevron-left" label="Back" onClick={() => back()} />}<span className="grow" /><IB icon="more" label="Note options" onClick={(e) => openMenu(e, [{ icon: 'trash', label: 'Delete', danger: true, run: () => { back(); trashNotes([note.id]); } }])} /></div>
      <form className="col gap16" style={{ flex: 1, justifyContent: 'center', maxWidth: 400, width: '100%', margin: '0 auto', padding: '0 20px 12vh', overflowY: 'auto' }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="empty"><Picture icon="lock" size={168} /><h1 className="h-m">{name} is locked</h1><p>{check ? 'Your notes password opens it. It never leaves this device.' : 'The notes password for this note was removed, so it cannot be opened.'}</p></div>
        {check && <><div className="field"><label htmlFor="notepw">Notes password</label><input id="notepw" className={`input ${bad ? 'bad' : ''}`} type="password" autoFocus data-focus autoComplete="current-password" value={pw} onChange={(e) => { setPw(e.target.value); setBad(false); }} />
          {bad && <span className="hint bad" role="alert">{wait ? `That didn't open it. Try again in ${wait} seconds.` : `That didn't open it. ${tries} ${tries === 1 ? 'try' : 'tries'} left, then a 20 second wait.`}</span>}</div>
          <button className="btn ink block" disabled={!pw || busy || !!wait}>{busy ? <><span className="spin" />Opening</> : 'Open it'}</button>
          {finger && <button type="button" className="btn line block" onClick={() => void touch()}><Icon name="fingerprint" />Use fingerprint or face</button>}
          <Link to="help" className="btn block">Forgot it?</Link></>}
      </form>
    </section>
  );
}
