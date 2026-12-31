// What a thing is about, whatever it is made of: a photo of a bill, a typed bill and a bill reminder are all Money.
// Read on the device from its words and links, so it works offline and without an account.

export type KindId = 'shopping' | 'recipe' | 'travel' | 'money' | 'watch' | 'work' | 'study' | 'health' | 'home' | 'people' | 'papers' | 'idea';
export type Kind = { id: KindId; label: string; one: string; icon: string; color: string };

export const KINDS: readonly Kind[] = [
  { id: 'shopping', label: 'Shopping', one: 'shopping', icon: 'bag', color: 'green' },
  { id: 'recipe', label: 'Recipes', one: 'a recipe', icon: 'pot', color: 'peach' },
  { id: 'travel', label: 'Places and trips', one: 'a place or trip', icon: 'pin-map', color: 'blue' },
  { id: 'money', label: 'Money', one: 'money', icon: 'wallet', color: 'yellow' },
  { id: 'watch', label: 'Read and watch', one: 'something to read or watch', icon: 'play', color: 'lilac' },
  { id: 'work', label: 'Work', one: 'work', icon: 'briefcase', color: 'sand' },
  { id: 'study', label: 'Study', one: 'study', icon: 'book', color: 'lilac' },
  { id: 'health', label: 'Health', one: 'health', icon: 'heart', color: 'peach' },
  { id: 'home', label: 'Home', one: 'the home', icon: 'house', color: 'sand' },
  { id: 'people', label: 'People', one: 'a person', icon: 'user', color: 'blue' },
  { id: 'papers', label: 'Papers', one: 'an important paper', icon: 'doc', color: 'yellow' },
  { id: 'idea', label: 'Ideas', one: 'an idea', icon: 'sparkle', color: 'green' },
];
export const kindOf = (id: string | null | undefined) => KINDS.find((k) => k.id === id) ?? null;
export const isKind = (id: unknown): id is KindId => typeof id === 'string' && KINDS.some((k) => k.id === id);

/** Words that point to a kind. 3 = says it by itself, 2 = likely, 1 = a hint that needs company. */
const WORDS: Record<KindId, [number, string][]> = {
  shopping: [[3, 'groceries|grocery|shopping list|to buy|wish ?list|sauda'], [2, 'buy|order online|supermarket|add to cart|discount code'], [1, 'milk|eggs?|bread|butter|onions?|tomatoes|potatoes|rice|sugar|flour|atta|doodh|chai|tea|shampoo|soap|detergent|tissues?|size|colour|color']],
  recipe: [[3, 'recipes?|ingredients|preheat|marinate|simmer|tablespoons?|teaspoons?|tbsp|tsp|biryani|karahi|nihari|haleem'], [2, 'bake|roast|fry|saut[eé]|boil|whisk|knead|dough|serves \\d+|curry|masala|oven|medium heat|high heat|low heat'], [1, 'salt|pepper|garlic|ginger|onions?|tomatoes|chicken|butter|oil|flour|cook|cumin|minutes']],
  travel: [[3, 'itinerary|trip to|travel(?:l?ing)? to|flights?|boarding pass|hotel|hostel|airbnb|visa application|road trip|packing list|sightseeing'], [2, 'trip|travel|airport|train ticket|bus ticket|check-?in|check-?out|passport|beach|mountains?|museum|restaurant|caf[eé]|places? to (?:go|eat|see|visit)|hunza|skardu|murree|directions'], [1, 'visit|jeep|route|map|nights?|luggage|jackets?|guide']],
  money: [[3, 'invoice|receipt|bank statement|budget|salary|electricity bill|gas bill|water bill|phone bill|bijli|amount due|total due|payment due|subtotal|account number|iban|loan|installments?|rent due'], [2, 'bill|paid|pay|refund|expenses?|savings?|tax|zakat|insurance premium|rent|owes?|debt|transfer|easypaisa|jazzcash|price|total'], [1, 'rs\\.?|pkr|usd|eur|cost|cash|card|bank|\\$|€|£']],
  watch: [[3, 'books? to read|to[- ]read|to watch|watch ?list|reading list|podcasts?|season \\d|episode \\d'], [2, 'movies?|films?|series|novel|author|chapters?|articles?|documentary|netflix|playlist|album|read later'], [1, 'read|watch|video|listen|blog|page']],
  work: [[3, 'meeting notes?|minutes of|agenda|action items?|stand-?up|sprint|deadline|stakeholders?|quarterly|job application|cover letter|performance review'], [2, 'meeting|client|project|proposal|office|team|presentation|interview|roadmap|report|launch|milestone|colleague'], [1, 'call|email|send|review|slides?|draft|schedule']],
  study: [[3, 'assignments?|homework|lecture|exams?|midterms?|finals?|syllabus|quiz|semester|thesis|flashcards?|course outline'], [2, 'study|chapter \\d+|university|school|college|professor|teacher|class|formula|theorem|definition|revision|grades?|fyp'], [1, 'learn|notes on|equation|essay|topic|exercise']],
  health: [[3, 'prescription|dosage|blood pressure|blood test|blood sugar|doctor|dentist|symptoms?|vaccine|vaccination|physio(?:therapy)?|diagnosis|calories|workout plan|dawai|dawa'], [2, 'medicines?|tablets?|capsules?|\\d+ ?mg|clinic|hospital|pharmacy|appointment|gym|workout|exercise|diet|allergy|allergic|sleep|weight|yoga|vitamins?'], [1, 'pain|fever|run|walk|water|health|steps']],
  home: [[3, 'plumber|electrician|carpenter|landlord|repairs?|wifi password|housekeeping|home renovation|furniture|gardening'], [2, 'clean(?:ing)?|laundry|fix|leak(?:ing)?|paint|curtains?|garden|plants?|kitchen|bathroom|bedroom|washing machine|fridge|generator|ups battery|ac service'], [1, 'house|home|room|shelf|lights?|water']],
  people: [[3, 'gift ideas?|birthday (?:gift|party|present)|guest list|contact details|met (?:with )?[a-z]+ at'], [2, 'gifts?|birthday|anniversary|wedding|shaadi|phone number|loves|favou?rite|mehndi|invite'], [1, 'mum|mom|dad|ammi|abbu|sister|brother|friend|wife|husband|family|kids']],
  papers: [[3, 'passport number|cnic|identity card|id card|driving licen[cs]e|birth certificate|marriage certificate|contract|agreement|policy number|warranty|registration number|affidavit|lease'], [2, 'certificate|licen[cs]e|expiry date|date of expiry|expires|document no|serial number|insurance policy|degree|transcript|signed'], [1, 'number|issued|valid|copy|form']],
  idea: [[3, 'ideas?|brainstorm|what if|concept|startup|app that|side project'], [2, 'maybe we could|could be|imagine|sketch|inspiration|name for|story about|dream'], [1, 'shop|design|build|make|invent|try']],
};
/** A link says a lot: a map is a place, a video is something to watch. */
const SITES: [KindId, RegExp][] = [
  ['travel', /(^|\.)(maps\.app\.goo\.gl|maps\.google\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|agoda\.com|tripadvisor\.[a-z.]+|skyscanner\.[a-z.]+|bookme\.pk|sastaticket\.pk)$/],
  ['watch', /(^|\.)(youtube\.com|youtu\.be|netflix\.com|spotify\.com|imdb\.com|goodreads\.com|medium\.com|substack\.com|vimeo\.com|ted\.com|wikipedia\.org|dawn\.com|bbc\.(com|co\.uk)|nytimes\.com|theguardian\.com|podcasts\.apple\.com)$/],
  ['shopping', /(^|\.)(amazon\.[a-z.]+|daraz\.(pk|com)|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|ikea\.com|temu\.com|shein\.com|foodpanda\.[a-z.]+)$/],
  ['recipe', /(^|\.)(allrecipes\.com|foodnetwork\.com|seriouseats\.com|bbcgoodfood\.com|tasty\.co|foodfusion\.com|kfoods\.com|cooking\.nytimes\.com)$/],
  ['work', /(^|\.)(linkedin\.com|indeed\.com|rozee\.pk|slack\.com|notion\.so|trello\.com|atlassian\.net|zoom\.us|meet\.google\.com|github\.com)$/],
  ['study', /(^|\.)(coursera\.org|udemy\.com|khanacademy\.org|edx\.org|scholar\.google\.com|arxiv\.org|quizlet\.com|classroom\.google\.com)$/],
];
const RULES = (Object.entries(WORDS) as [KindId, [number, string][]][]).map(([id, w]) => [id, w.map(([n, s]) => [n, new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, 'giu')] as const)] as const);

export const linksIn = (text: string) => [...text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => m[0]);
const hostOf = (u: string) => { try { const x = new URL(u); return /^(www\.)?google\.[a-z.]+$/.test(x.hostname) && x.pathname.startsWith('/maps') ? 'maps.google.com' : x.hostname.replace(/^www\./, ''); } catch { return ''; } };

/**
 * The best guess, or null when nothing speaks clearly. The first line counts double: it is the title.
 * `list` marks a checklist, which leans a set of small things towards Shopping.
 */
export function guessKind(text: string, opts: { list?: boolean } = {}): KindId | null {
  const all = text.slice(0, 4000);
  const words = all.replace(/https?:\/\/\S+/gi, ' ');
  const title = words.split('\n').find((l) => l.trim()) ?? '';
  const score = new Map<KindId, number>();
  const add = (k: KindId, n: number) => score.set(k, (score.get(k) ?? 0) + n);
  for (const [id, rules] of RULES) for (const [n, re] of rules) {
    // The same word again adds nothing; another one does.
    const hits = (t: string) => new Set([...t.matchAll(re)].map((m) => m[0].toLowerCase())).size;
    add(id, n * Math.min(4, hits(words)) + n * Math.min(2, hits(title)));
  }
  for (const u of linksIn(all)) { const h = hostOf(u); const s = [...SITES].reverse().find(([, re]) => re.test(h)); if (s) add(s[0], 5); }
  if (opts.list && (score.get('shopping') ?? 0) >= 2) add('shopping', 2);
  const [first, second] = [...score].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < 3) return null;
  // A tie means it could be either: better left for the person than put in the wrong place.
  return second && second[1] === first[1] ? null : first[0];
}
