// Speech, recording, sharing and downloads.
import { isAndroid } from './platform';

// ── Speech ──────────────────────────────────────────────────────────
type SR = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void; onend: () => void; start(): void; stop(): void;
};
const SRClass = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;

/** Android's in-app browser engine has no speech service, so the app records instead. */
export const canDictate = Boolean(SRClass) && !isAndroid && !window.pinboardDesktop;

/** Live dictation via the browser's speech engine. Returns a stop function. */
export function dictate(onText: (text: string, final: boolean) => void, onEnd: (err?: string) => void, lang = navigator.language || 'en-US') {
  if (!SRClass) { onEnd('unsupported'); return () => undefined; }
  const r = new SRClass();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  r.onresult = (e) => {
    let text = '';
    let final = false;
    for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; final = e.results[i].isFinal; }
    onText(text, final);
  };
  r.onerror = (e) => onEnd(e.error);
  r.onend = () => onEnd();
  r.start();
  return () => r.stop();
}

/** Records audio with MediaRecorder (used for voice notes and when live dictation is missing). */
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const started = Date.now();
  rec.start(500);
  return {
    started,
    stop: () => new Promise<Blob>((resolve) => {
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] }));
      };
      rec.stop();
    }),
    cancel: () => { rec.onstop = null; rec.stop(); stream.getTracks().forEach((t) => t.stop()); },
  };
}

export async function download(blob: Blob, filename: string) {
  if (isAndroid) { await shareFile(blob, filename); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Android has no download folder for apps: the share sheet offers Files, Drive, Mail and the rest. */
async function shareFile(blob: Blob, filename: string) {
  const [{ Filesystem, Directory }, { Share }, { blobToBase64 }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share'), import('./api')]);
  const { uri } = await Filesystem.writeFile({ path: filename.replace(/[/\\:*?"<>|]/g, '-'), data: await blobToBase64(blob), directory: Directory.Cache });
  await Share.share({ files: [uri] }).catch(() => undefined);
}

/** Opens the system share sheet, or copies the text where there is none. Returns what happened. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied'> {
  if (isAndroid) { const { Share } = await import('@capacitor/share'); await Share.share({ title, text }).catch(() => undefined); return 'shared'; }
  if (navigator.share && /android|iphone|ipad|mac/i.test(navigator.userAgent) && !window.pinboardDesktop) {
    try { await navigator.share({ title, text }); return 'shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
