// Turns "500 chai aur 1200 petrol kal" into expenses. Works on typed or spoken text in English, Urdu, Roman Urdu,
// Punjabi, Arabic and Turkish, on the device. From the owner's Stash app.

/** Words that point to a category. Longer, more exact lists come first, so "gas bill" is a bill and "gas" alone is fuel. */
const HINTS: [string, RegExp][] = ([
  ['Bills', 'k-electric|lesco|iesco|fesco|gepco|mepco|ptcl|nayatel|stormfiber|bijli|electric|internet|wifi|wi-fi|broadband|recharge|mobile load|easyload|easy load|load|jazz|zong|telenor|ufone|bill|rent|kiraya|بجلی|بل|کرایہ|لوڈ|انٹرنیٹ|كهرباء|فاتورة|إيجار|انترنت|fatura|elektrik|kira|internet'],
  ['Transport', 'careem|uber|bykea|indrive|in drive|yango|rickshaw|rikshaw|taxi|cabs?(?!\\p{L})|bus|metro|train|petrol|fuel|diesel|cng|gas|pso|shell|parking|toll|bike|ride|fare|kiraya gari|پٹرول|رکشہ|رکشا|ٹیکسی|بس|گاڑی|پارکنگ|بنزين|تاكسي|حافلة|وقود|benzin|taksi|otobüs|otopark|yakıt'],
  ['Groceries', 'imtiaz|carrefour|metro cash|al-fatah|al fatah|chase up|naheed|grocer|groceries|sabzi|sabzee|vegetable|fruit|phal|atta|flour|doodh|milk|dahi|anda(?!\\p{L})|anday|eggs|bread|chawal|rice|daal|dal|cheeni|sugar|ghee|oil|gosht|meat|chicken|kiryana|karyana|sauda|supermarket|mart|سبزی|دودھ|آٹا|انڈے|پھل|گوشت|سودا|کریانہ|چینی|چاول|بقالة|خضار|حليب|خبز|market|bakkal|sebze|süt|ekmek|meyve|yumurta'],
  ['Food', 'chai|tea(?!\\p{L})|coffee|cafe|café|kahva|biryani|karahi|burger|pizza|shawarma|samosa|paratha|roti|naan|lunch|dinner|breakfast|nashta|khana|snack|restaurant|hotel|foodpanda|food panda|kfc|mcdonald|savour|savor|dhaba|juice|ice cream|cake|bakery|gloria|espresso|food|چائے|کھانا|ناشتہ|بریانی|روٹی|برگر|پیزا|سموسہ|سموسے|قهوة|شاي|غداء|عشاء|فطور|مطعم|طعام|çay|kahve|yemek|kahvaltı|öğle|akşam|simit|döner|restoran'],
  ['Health', 'doctor|clinic|hospital|medicine|dawai|dawa|pharmacy|chemist|labs?(?!\\p{L})|tests?(?!\\p{L})|dentist|gym|fitness|dvago|servaid|دوائی|دوا|ڈاکٹر|ہسپتال|دواء|طبيب|صيدلية|مستشفى|ilaç|doktor|eczane|hastane|spor salonu'],
  ['Education', 'school|college|university|tuition|fee|fees|books?(?!\\p{L})|kitab|course|stationery|copy|pencil|exam|سکول|اسکول|فیس|کتاب|ٹیوشن|مدرسة|كتاب|جامعة|رسوم|okul|kitap|kurs|kırtasiye'],
  ['Gifts', 'gift|tohfa|birthday|eidi|salami|shadi|wedding|sadqa|sadqah|charity|donation|zakat|khairat|تحفہ|عیدی|صدقہ|سلامی|هدية|صدقة|عيدية|hediye|bağış|harçlık'],
  ['Travel', 'flight|airline|pia|airblue|serene|daewoo|faisal movers|hostel|airbnb|booking|visa|trip|ticket|سفر|ٹکٹ|رحلة|تذكرة|فندق|uçak|bilet|otel|tatil'],
  ['Shopping', 'daraz|khaadi|outfitters|sapphire|gul ahmed|alkaram|limelight|j\\.|junaid|bata|servis|clothes|kapray|kapre|kapra|shoes|jootay|joote|shirt|jeans|mall|temu|amazon|makeup|کپڑے|جوتے|ملابس|حذاء|kıyafet|ayakkabı|alışveriş'],
] as [string, string][]).map(([c, words]) => [c, new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${words})(?![\\p{L}]{4,})`, 'iu')]);
export const guessCategory = (text: string) => HINTS.find(([, re]) => re.test(` ${text}`))?.[0] ?? 'Other';

const UNITS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  ek: 1, aik: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chay: 6, chhe: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, no: 9, das: 10, bees: 20, tees: 30, pachas: 50, dedh: 1.5, dhai: 2.5, adha: 0.5,
  'ایک': 1, 'اک': 1, 'دو': 2, 'تین': 3, 'تن': 3, 'چار': 4, 'پانچ': 5, 'پنج': 5, 'چھ': 6, 'سات': 7, 'ست': 7, 'آٹھ': 8, 'اٹھ': 8, 'نو': 9, 'دس': 10, 'بیس': 20, 'تیس': 30, 'پچاس': 50, 'ڈیڑھ': 1.5, 'ڈھائی': 2.5,
  'ثلاثة': 3, 'أربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'ثمانية': 8, 'تسعة': 9, 'عشرة': 10, 'ثلاث': 3, 'أربع': 4, 'خمس': 5, iki: 2, 'üç': 3, 'dört': 4, 'beş': 5, 'altı': 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, elli: 50,
};
const TIMES: Record<string, number> = { k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, hundred: 100, sau: 100, so: 100, lakh: 1e5, lac: 1e5, 'ہزار': 1e3, 'سو': 100, 'لاکھ': 1e5, 'لکھ': 1e5, 'ألف': 1e3, 'آلاف': 1e3, 'الف': 1e3, 'مئة': 100, 'مائة': 100, 'yüz': 100, bin: 1e3 };
/** These stand for an amount on their own: "sau ki chai", "yüz lira". */
const ALONE = new Set(['ہزار', 'سو', 'ألف', 'مئة', 'yüz', 'bin', 'sau', 'hazar']);
const WHEN: Record<string, number> = { yesterday: 1, kal: 1, 'کل': 1, 'أمس': 1, 'امس': 1, 'dün': 1, parson: 2, 'پرسوں': 2, today: 0, aaj: 0, 'آج': 0, 'اج': 0, 'اليوم': 0, 'bugün': 0 };
const NOISE = new Set('i we the a an for on at in of to my me spent spend paid pay gave bought buy got cash rupees rupee rupay rupaye rs rs. pkr lira tl was is and ka ki ke ko per pe par se liye liya kharch kiya kiye kiay diye diya di maine mein main ne tha thay hai gaya روپے روپیہ روپئے کا کی کے کو پر لیے لئی خرچ کیے کیا کیتے دیے دیا دتے دتا میں نے دا دی دے تے وچ روبية روبيه على في من صرفت دفعت اشتريت بـ ب için harcadım verdim ödedim aldım rupi'.split(' '));
export const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٬/g, ',').replace(/٫/g, '.');
const SPLIT = /\s*(?:[;\n+،؛]|,(?!\d{2,3})|\.\s|\s(?:and|aur|plus|then|phir|اور|تے|پھر|ve|sonra|ثم)\s)\s*/iu;

/** Reads the words of one part into amounts (numbers) and everything else (words). */
type Piece = { word: string; n?: number; marked?: boolean };
function pieces(part: string): Piece[] {
  const words = part.split(/\s+/).filter(Boolean), out: Piece[] = [];
  for (let i = 0; i < words.length; i++) {
    let total = 0, last = Infinity, j = i, marked = false;
    while (j < words.length) {
      const w = words[j].toLowerCase(), digit = /^(\d[\d,]*(?:\.\d+)?)(k)?$/.exec(w), n = digit ? Number(digit[1].replace(/,/g, '')) : UNITS[w], next = TIMES[words[j + 1]?.toLowerCase()];
      if (digit?.[2]) { if (1e3 >= last) break; total += n * 1e3; last = 1e3; j++; marked = true; }
      else if (n !== undefined && next) { if (next >= last) break; total += n * next; last = next; j += 2; marked = true; }
      else if (digit && n < last) { if (j > i && last === Infinity) break; total += n; last = 0; j++; break; }
      else if (j === i && ALONE.has(w)) { total = TIMES[w]; last = total; j++; marked = true; }
      else break;
    }
    if (j > i && total > 0) { out.push({ n: Math.round(total), marked, word: words.slice(i, j).join(' ') }); i = j - 1; } else out.push({ word: words[i] });
  }
  const amounts = out.filter((p) => p.n);
  // "2 roti 60": when a clear price is there too, a small bare number is a count.
  if (amounts.some((p) => p.n! >= 10)) for (const p of amounts) if (p.n! < 10 && !p.marked) delete p.n;
  return out;
}
const tidy = (words: string[]) => {
  const keep = words.map((w) => w.replace(/^[.,:;!?\-–]+|[.,:;!?\-–]+$/g, '')).filter(Boolean); while (keep.length && NOISE.has(keep[0].toLowerCase())) keep.shift(); while (keep.length && NOISE.has(keep.at(-1)!.toLowerCase())) keep.pop();
  const s = keep.join(' ').slice(0, 40).trim(); return s ? s[0].toLocaleUpperCase() + s.slice(1) : '';
};
export type Spoken = { title: string; amount: number; category: string; /** Days before today. */ ago: number };
/** Up to 10 expenses. Empty when no amount was found. */
export function parseExpenses(input: string): Spoken[] {
  const text = latinDigits(String(input ?? '').slice(0, 400)).replace(/\b(?:rs|pkr)\.?\s*(?=\d)/gi, '').replace(/(\d)\s*(?:\/-|rs\b\.?|pkr\b|rupees\b|₨)/gi, '$1 ').replace(/₨/g, '');
  const found: { title: string; amount: number; day: number }[] = [];
  let day = 0;
  for (const part of text.split(SPLIT)) {
    if (!part?.trim()) continue;
    let back: number | null = null; const list = pieces(part).filter((p) => { const w = p.word.toLowerCase().replace(/[.,!?]+$/, ''); if (!p.n && Object.hasOwn(WHEN, w)) { back = WHEN[w]; return false; } return true; }), first = list.findIndex((p) => p.n);
    if (back !== null) day = back;
    if (first < 0) { const t = tidy(list.map((p) => p.word)), prev = found.at(-1); if (t && prev && !prev.title) prev.title = t; continue; }
    const leads = !tidy(list.slice(0, first).map((p) => p.word)); let words: string[] = [], amount: number | null = null;
    const push = () => { if (amount) found.push({ title: tidy(words), amount, day }); words = []; amount = null; };
    for (const p of list) { if (p.n) { if (leads) push(); amount = p.n; if (!leads) push(); } else words.push(p.word); }
    if (leads) push(); else if (tidy(words) && found.length) { const prev = found.at(-1)!; prev.title = prev.title || tidy(words); }
    if (back !== null) for (const f of found.slice(-list.filter((p) => p.n).length)) f.day = back;
  }
  return found.filter((f) => f.amount > 0 && f.amount <= 100_000_000).slice(0, 10).map(({ title, amount, day: d }) => ({ title, amount, category: guessCategory(title), ago: d }));
}
