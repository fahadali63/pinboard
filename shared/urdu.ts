// Urdu written with English letters: "kal 6 baje ammi ko call". The days and times are turned into the words
// parse.ts reads, on the device. Text without a clear day or time to come is left alone.

const W = (s: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, 'iu');
const PART: Record<string, string> = { subah: 'morning', dopahar: 'afternoon', dopeher: 'afternoon', dopehar: 'afternoon', shaam: 'evening', sham: 'evening', raat: 'night' };
const PARTS = Object.keys(PART).join('|');
const DAYS: [string, string][] = [['peer|pir', 'monday'], ['mangal', 'tuesday'], ['budh', 'wednesday'], ['jumerat|jumeraat', 'thursday'], ['jumma|juma|jummah', 'friday'], ['hafte', 'saturday'], ['itwar|itwaar', 'sunday']];
const TIME = `(\\d{1,2}(?:[:.]\\d{2})?)\\s*baj(?:e|ay|ey)`;
/** Something still to do. "Kal" alone can be yesterday. */
const TO_DO = W('\\p{L}+(?:na|ni|ne)\\s+(?:hai|hain|he)|karna|karni|jana|jaana|lena|leni|dena|deni|bhejna|milna|yaad|call|phone|message|meeting|appointment|dentist|doctor|dawai|dawa|exam|paper|bill');
const DONE = W('tha|thi|gaya|gayi|gaye|kiya|kiye|dekha|dekhi|liya|liye|aaya|aayi|hua|hui|khaya|mila|mili');

export function fromRomanUrdu(text: string): string {
  let s = text;
  const when: string[] = [];
  const take = (re: RegExp, to: (m: RegExpExecArray) => string) => { const m = re.exec(s); if (!m) return false; when.push(to(m)); s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; return true; };
  const at = (n: string, part?: string) => `at ${n.replace('.', ':')}${part ? (PART[part.toLowerCase()] === 'night' ? ' at night' : ` in the ${PART[part.toLowerCase()]}`) : ''}`;

  const clock = W(TIME).test(s), soon = clock || (TO_DO.test(s) && !DONE.test(s));
  if (soon) {
    let part: string | undefined;
    // "kal subah 9 baje", "9 baje raat ko"
    if (!take(W(`(${PARTS})\\s+(?:ko\\s+)?${TIME}`), (m) => at(m[2], m[1])) && !take(W(`${TIME}\\s+(${PARTS})(?:\\s+ko)?`), (m) => at(m[1], m[2])) && !take(W(`${TIME}(?:\\s+(?:tak|se))?`), (m) => at(m[1]))) {
      const m = W(`(?:kal|aaj|parson|parso)\\s+(${PARTS})(?:\\s+ko)?`).exec(s);
      if (m) { part = PART[m[1].toLowerCase()]; s = s.replace(W(`(${PARTS})(?:\\s+ko)?`), ' '); }
    }
    take(W('kal(?:\\s+ko)?'), () => `tomorrow${part ? ` ${part}` : ''}`)
      || take(W('parson|parso'), () => `the day after tomorrow${part ? ` in the ${part}` : ''}`)
      || take(W('aaj'), () => (part ? (part === 'night' ? 'tonight' : `this ${part}`) : 'today'));
  }
  take(W('har\\s+roz|rozana|rozaana'), () => 'every day') || take(W('har\\s+hafte'), () => 'every week') || take(W('har\\s+(?:mahine|maheene)'), () => 'every month') || take(W('har\\s+saal'), () => 'every year');
  for (const [w, d] of DAYS) if (take(W(`har\\s+(?:${w})(?:\\s+ko)?`), () => `every ${d}`) || take(W(`(?:${w})\\s+(?:ko|ke\\s+din)`), () => `on ${d}`)) break;
  if (!when.length) {
    // "15 january ko bill"
    const dated = s.replace(/(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\s+ko(?=\s)/i, '$1');
    return dated;
  }
  s = s.replace(/\s+/g, ' ').trim();
  const call = /^(.+?)\s+ko\s+(call|phone|message)(?:\s+(?:karna|karni|karo|kar))?(?:\s+(?:hai|he))?$/iu.exec(s);
  return `${call ? `${call[2]} ${call[1].replace(/^\p{L}/u, (c) => c.toUpperCase())}` : s} ${when.join(' ')}`;
}
