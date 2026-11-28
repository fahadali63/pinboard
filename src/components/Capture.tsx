import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { api, blobToBase64 } from '../lib/supabase';
import { canDictate, dictate, startRecording } from '../lib/device';
import { guessTimezone } from '../../shared/time';

const EXAMPLES = [
  'Remind me to bring onions tomorrow',
  'Add milk, eggs and bread to my shopping list',
  'Pay rent on the 1st every month at 10am',
  "What's on today?",
  'Note: the Wi-Fi password at office is …',
  'Her birthday is 14 March',
];

type Msg = { who: 'me' | 'bot' | 'err'; text: string };

/** Plain-language capture: type or talk; Gemini turns it into notes, reminders and dates. */
export function Capture() {
  const s = useStore();
  const [text, setText] = useState('');
  const [log, setLog] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const recRef = useRef<Awaited<ReturnType<typeof startRecording>> | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => { logEnd.current?.scrollIntoView({ block: 'end' }); }, [log]);
  useEffect(() => () => { stopRef.current?.(); recRef.current?.cancel(); }, []);

  async function send(input: { text?: string; audio?: { mime: string; data: string } }) {
    if (busy) return;
    setBusy(true);
    setLog((l) => [...l, { who: 'me', text: input.text ?? 'Voice message' }]);
    setText('');
    try {
      const out = await api<{ reply: string }>('/api/assist', { ...input, tz: s.profile?.timezone ?? guessTimezone() });
      setLog((l) => [...l, { who: 'bot', text: out.reply }]);
      // Realtime updates the lists; reload as a fallback if realtime isn't on.
      setTimeout(() => s.loadAll(), 1200);
    } catch (e) {
      setLog((l) => [...l, { who: 'err', text: (e as Error).message }]);
    } finally {
      setBusy(false);
      ta.current?.focus();
    }
  }

  async function mic() {
    if (listening) {
      stopRef.current?.();
      if (recRef.current) {
        const blob = await recRef.current.stop();
        recRef.current = null;
        setListening(false);
        if (blob.size > 4.2e6) { setLog((l) => [...l, { who: 'err', text: 'That recording is too long. Keep voice requests under about two minutes.' }]); return; }
        send({ audio: { mime: blob.type, data: await blobToBase64(blob) } });
      }
      return;
    }
    if (canDictate) {
      setListening(true);
      let final = '';
      stopRef.current = dictate(
        (t, isFinal) => { setText(t); if (isFinal) final = t; },
        (err) => {
          setListening(false);
          stopRef.current = null;
          if (err && err !== 'no-speech' && err !== 'aborted') setLog((l) => [...l, { who: 'err', text: err === 'not-allowed' ? 'Microphone access was blocked.' : `Dictation stopped (${err}).` }]);
          if (final.trim()) send({ text: final.trim() });
        },
      );
      return;
    }
    // No live dictation (e.g. Firefox): record and let Gemini listen.
    try { recRef.current = await startRecording(); setListening(true); }
    catch { setLog((l) => [...l, { who: 'err', text: 'Microphone access was blocked.' }]); }
  }

  const canSend = text.trim().length > 0 && !busy;

  return (
    <Sheet title="Capture" onClose={() => s.setCapture(false)} className="capture">
      <div className="capture-input">
        <textarea ref={ta} autoFocus rows={2} value={text} placeholder={listening ? 'Listening…' : 'Remind me to… · Add … to my notes · What’s on today?'}
          aria-label="Tell Keepsake what to do" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (canSend) send({ text: text.trim() }); } }} />
        {canSend
          ? <button className="mic send" aria-label="Send" onClick={() => send({ text: text.trim() })}><Icon name="send" /></button>
          : <button className={`mic ${listening ? 'live' : ''}`} aria-label={listening ? 'Stop listening' : 'Speak'} aria-pressed={listening} onClick={mic} disabled={busy}>
              <Icon name={listening ? 'stop' : 'mic'} />
            </button>}
      </div>
      {log.length === 0 ? (
        <div className="capture-examples">
          {EXAMPLES.map((x) => <button key={x} onClick={() => { setText(x.replace(' …', ' ')); ta.current?.focus(); }}>{x}</button>)}
        </div>
      ) : (
        <div className="capture-log" aria-live="polite">
          {log.map((m, i) => <div key={i} className={`bubble ${m.who}`}>{m.text}</div>)}
          {busy && <div className="bubble bot faint">Working on it…</div>}
          <div ref={logEnd} />
        </div>
      )}
    </Sheet>
  );
}
