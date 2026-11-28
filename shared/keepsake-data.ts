// Special-days catalogue carried over from Keepsake v1 (keepsakeai.netlify.app).
// rule: {m,d} fixed date | {m,nth,wd} nth weekday of month (wd 0 = Sunday, nth -1 = last)

export type Alert = { days: number; time: string };
export type DayRule = { m: number; d?: number; nth?: number; wd?: number };
export type SpecialDay = { id: string; name: string; rule: DayRule; cat: string; rel?: "gf" | "wife"; key?: boolean; off?: boolean; about: string; idea: string };

export const DEFAULT_ALERTS: Alert[] = [
  { days: 3, time: '09:00' },
  { days: 1, time: '23:00' },
  { days: 0, time: '08:00' },
];
export const ALERT_PRESETS: Record<string, Alert[]> = {
  Standard: [{ days: 3, time: "09:00" }, { days: 1, time: "23:00" }, { days: 0, time: "08:00" }],
  Gentle: [{ days: 1, time: '20:00' }, { days: 0, time: '08:00' }],
  'Never miss': [{ days: 7, time: '10:00' }, { days: 3, time: '09:00' }, { days: 1, time: '18:00' }, { days: 1, time: '23:00' }, { days: 0, time: '08:00' }],
};

/* ---------------------------------------------------------
   Special days. rule: {m,d} fixed  |  {m,nth,wd} nth weekday (wd 0=Sun)
   rel: 'gf' | 'wife' → shown based on relationship setting
   key: true → the big ones
   --------------------------------------------------------- */
export const SPECIAL_DAYS: SpecialDay[] = [
  { id: 'hug-natl', name: 'National Hugging Day', rule: { m: 1, d: 21 }, cat: 'Fun', about: 'A low-key excuse for extra affection.', idea: 'Long hug + a short note on why she is your favourite person.' },
  { id: 'spouses', name: 'National Spouses Day', rule: { m: 1, d: 26 }, cat: 'Romance', rel: 'wife', about: 'Celebrates husbands and wives.', idea: 'Cook her favourite meal or plan a quiet dinner out.' },
  { id: 'rose', name: 'Rose Day', rule: { m: 2, d: 7 }, cat: 'Valentine week', about: 'Day 1 of Valentine week — the classic flower day.', idea: 'A single long-stem red rose, or her favourite colour.' },
  { id: 'propose', name: 'Propose Day', rule: { m: 2, d: 8 }, cat: 'Valentine week', about: 'Day 2 of Valentine week.', idea: 'Re-propose in a small way — "I would choose you again" note.' },
  { id: 'choc', name: 'Chocolate Day', rule: { m: 2, d: 9 }, cat: 'Valentine week', about: 'Day 3 of Valentine week.', idea: 'Premium box of her favourite chocolate (not just any).' },
  { id: 'teddy', name: 'Teddy Day', rule: { m: 2, d: 10 }, cat: 'Valentine week', about: 'Day 4 of Valentine week.', idea: 'A soft teddy — or something cozy like a blanket or hoodie.' },
  { id: 'promise', name: 'Promise Day', rule: { m: 2, d: 11 }, cat: 'Valentine week', about: 'Day 5 of Valentine week.', idea: 'Write three promises you will actually keep this year.' },
  { id: 'hug', name: 'Hug Day', rule: { m: 2, d: 12 }, cat: 'Valentine week', about: 'Day 6 of Valentine week.', idea: 'Show up in person if you can. Hugs do not travel well by text.' },
  { id: 'kiss', name: 'Kiss Day', rule: { m: 2, d: 13 }, cat: 'Valentine week', about: 'Day 7 of Valentine week.', idea: 'Lip balm or lipstick in her shade + a sweet message.' },
  { id: 'valentine', name: "Valentine's Day", rule: { m: 2, d: 14 }, cat: 'Romance', key: true, about: 'The big one. Restaurants book out early.', idea: 'Book dinner at least a week ahead. Flowers + handwritten card + one thoughtful gift.' },
  { id: 'womens', name: "International Women's Day", rule: { m: 3, d: 8 }, cat: 'Her', key: true, about: 'Honours women everywhere — including her.', idea: 'Tell her specifically what you admire about her. Flowers are welcome.' },
  { id: 'white', name: 'White Day', rule: { m: 3, d: 14 }, cat: 'Romance', off: true, about: 'Popular in East Asia — a month after Valentine’s.', idea: 'White chocolate, white flowers, or jewellery.' },
  { id: 'proposal', name: 'National Proposal Day', rule: { m: 3, d: 20 }, cat: 'Romance', off: true, about: 'Popular day for proposals.', idea: 'Planning to propose? Start ring research 2 months earlier.' },
  { id: 'flower', name: 'National Flower Day', rule: { m: 3, d: 21 }, cat: 'Her', about: 'Welcomes spring with flowers.', idea: 'Surprise bouquet delivered to her work or home.' },
  { id: 'mothers', name: "Mother's Day", rule: { m: 5, nth: 2, wd: 0 }, cat: 'Family', about: '2nd Sunday of May (US/most countries). Covers your mum, her mum, or her if she is a mother.', idea: 'Message her mum too — it scores real points.' },
  { id: 'bff', name: 'National Best Friends Day', rule: { m: 6, d: 8 }, cat: 'Fun', about: 'For the person who is also your best friend.', idea: 'Recreate your favourite memory or inside joke.' },
  { id: 'kissing', name: 'International Kissing Day', rule: { m: 7, d: 6 }, cat: 'Fun', about: 'Exactly what it sounds like.', idea: 'Something playful — no gift needed.' },
  { id: 'lipstick', name: 'National Lipstick Day', rule: { m: 7, d: 29 }, cat: 'Her', about: 'A fun beauty holiday.', idea: 'Gift her favourite shade (check the one she uses most).' },
  { id: 'girlfriend', name: 'National Girlfriend Day', rule: { m: 8, d: 1 }, cat: 'Her', rel: 'gf', key: true, about: 'Celebrates girlfriends — romantic and best-friend kind.', idea: 'Date night of her choosing + a card listing why she is the best.' },
  { id: 'sisters', name: 'Sisters Day', rule: { m: 8, nth: 1, wd: 0 }, cat: 'Family', off: true, about: '1st Sunday of August.', idea: 'Wish her sister — or your own.' },
  { id: 'wife', name: 'Wife Appreciation Day', rule: { m: 9, nth: 3, wd: 0 }, cat: 'Her', rel: 'wife', key: true, about: '3rd Sunday of September (US). Some calendars list a different Sunday — this app uses the 3rd.', idea: 'Take every chore off her plate for the day + dinner she does not have to plan.' },
  { id: 'daughters', name: 'National Daughters Day', rule: { m: 9, nth: 4, wd: 0 }, cat: 'Family', off: true, about: '4th Sunday of September (US).', idea: 'If you have a daughter — a small gift and quality time.' },
  { id: 'girlchild', name: 'International Day of the Girl', rule: { m: 10, d: 11 }, cat: 'Her', about: 'UN day recognising girls and their rights.', idea: 'A thoughtful message — or donate to a girls’ education charity in her name.' },
  { id: 'sweetest', name: 'Sweetest Day', rule: { m: 10, nth: 3, wd: 6 }, cat: 'Romance', about: '3rd Saturday of October — a mini Valentine’s in autumn.', idea: 'Candy, flowers, or a small sweet surprise.' },
  { id: 'chocnat', name: 'National Chocolate Day', rule: { m: 10, d: 28 }, cat: 'Fun', about: 'A day for chocolate.', idea: 'Her favourite dessert spot, unannounced.' },
  { id: 'xmaseve', name: 'Christmas Eve', rule: { m: 12, d: 24 }, cat: 'Holiday', off: true, about: 'Turn on if you celebrate.', idea: 'Order gifts 2 weeks before — shipping gets slow.' },
  { id: 'nye', name: "New Year's Eve", rule: { m: 12, d: 31 }, cat: 'Holiday', about: 'Plan the midnight moment.', idea: 'Book plans early. Be next to her (or on a call) at midnight.' },
];

export const EVENT_TYPES: Record<string, { label: string }> = {
  birthday: { label: "Birthday" },
  anniversary: { label: "Anniversary" },
  milestone: { label: "Milestone" },
  other: { label: "Other" },
};

/* Dates worth tracking — one tap to add */
export const ADD_IDEAS: { title: string; type: string; why: string }[] = [
  { title: "Her birthday", type: 'birthday', why: 'Non-negotiable. Add her birth year to see her age.' },
  { title: 'Our anniversary', type: 'anniversary', why: 'Relationship or wedding / nikah date.' },
  { title: 'The day we met', type: 'milestone', why: 'Remembering this one is a quiet superpower.' },
  { title: 'Our first date', type: 'milestone', why: 'Recreate it every year.' },
  { title: 'Engagement day', type: 'anniversary', why: 'The day she said yes.' },
  { title: "Her mother's birthday", type: 'birthday', why: 'Wishing her parents earns a lot of respect.' },
  { title: "Her father's birthday", type: 'birthday', why: 'Same as above.' },
  { title: "Her best friend's birthday", type: 'birthday', why: 'Helps her plan; shows you pay attention.' },
  { title: "Her sibling's birthday", type: 'birthday', why: 'Easy win, often forgotten.' },
  { title: 'Her work anniversary', type: 'milestone', why: 'Celebrate her career, not just the relationship.' },
  { title: 'Her graduation day', type: 'milestone', why: 'Proud moment worth remembering.' },
  { title: 'Moved in together', type: 'milestone', why: 'Your home’s birthday.' },
  { title: "Her pet's birthday", type: 'birthday', why: 'Trust us — this one lands.' },
  { title: 'Her big exam / interview', type: 'other', why: 'One-time: send luck the morning of.' },
];

export const GIFT_IDEAS: { cat: string; t: string; d: string; cost: string }[] = [
  { cat: 'Thoughtful', t: 'Letter of 25 reasons', d: 'Handwritten — why you love her. Costs nothing, kept forever.', cost: 'Free' },
  { cat: 'Thoughtful', t: 'Photo book of your year', d: 'Print your best photos together with short captions.', cost: '$$' },
  { cat: 'Thoughtful', t: 'Recreate your first date', d: 'Same place, same order, same outfit if you can.', cost: '$$' },
  { cat: 'Thoughtful', t: 'Star map of the night you met', d: 'Custom print of the sky on that date and location.', cost: '$$' },
  { cat: 'Thoughtful', t: 'Open-when letters', d: '“Open when you’re sad / bored / miss me / proud”.', cost: 'Free' },
  { cat: 'Experiences', t: 'Surprise dinner', d: 'Book her favourite place — or the one she keeps mentioning.', cost: '$$' },
  { cat: 'Experiences', t: 'Spa or massage booking', d: 'Gift a full afternoon of rest.', cost: '$$$' },
  { cat: 'Experiences', t: 'Cooking class together', d: 'Learn her favourite cuisine side by side.', cost: '$$' },
  { cat: 'Experiences', t: 'Sunset picnic', d: 'Blanket, her snacks, a speaker, golden hour.', cost: '$' },
  { cat: 'Experiences', t: 'Weekend getaway', d: 'Plan everything; she just packs.', cost: '$$$' },
  { cat: 'Experiences', t: 'Concert / show tickets', d: 'Her favourite artist — not yours.', cost: '$$$' },
  { cat: 'Gifts', t: 'Initial or birthstone necklace', d: 'Delicate, personal, wearable every day.', cost: '$$' },
  { cat: 'Gifts', t: 'Her favourite perfume', d: 'Check the bottle on her dresser first.', cost: '$$$' },
  { cat: 'Gifts', t: 'Flowers + favourite chocolate', d: 'Classic for a reason. Order 3 days ahead.', cost: '$' },
  { cat: 'Gifts', t: 'Quality skincare set', d: 'Stick to brands she already uses.', cost: '$$' },
  { cat: 'Gifts', t: 'Something she mentioned', d: 'Note it in the event notes the moment she says it.', cost: 'Any' },
  { cat: 'Low budget', t: 'Breakfast in bed', d: 'Coffee the way she likes it, flowers on the tray.', cost: '$' },
  { cat: 'Low budget', t: 'Coupon book', d: '“One foot massage”, “You pick the movie”, “No chores day”.', cost: 'Free' },
  { cat: 'Low budget', t: 'Her-choice movie night', d: 'Her films, her snacks, phones away.', cost: '$' },
  { cat: 'Long distance', t: 'Scheduled flower delivery', d: 'Arrives on the morning of — time it with your 8 AM text.', cost: '$$' },
  { cat: 'Long distance', t: 'Same-meal video date', d: 'Order the same food to both places and eat together on video.', cost: '$$' },
  { cat: 'Long distance', t: 'Midnight call', d: 'Be the first voice she hears at 12:00. That’s the 11 PM reminder.', cost: 'Free' },
];

export const TIPS: string[] = [
  'Order flowers 3 days early — that’s exactly when your first reminder fires.',
  'Restaurants book out for Valentine’s 1–2 weeks ahead.',
  'The 11 PM reminder is your cue to be the first wish at midnight.',
  'Write gift hints in an event’s notes the moment she mentions something.',
  'A handwritten card beats an expensive gift with no card.',
];

/* ---------------------------------------------------------
   Message templates. {her} {me} {years} {age}
   --------------------------------------------------------- */
export const TEMPLATES: Record<string, { label: string; subject: string; bodies: string[] }> = {
  birthday: {
    label: 'Birthday',
    subject: 'Happy birthday, {her}',
    bodies: [
      'Happy birthday, {her}.\n\nAnother year of you is the best thing that could happen to this world — and to me. I hope today feels as special as you make every ordinary day feel.\n\nCan’t wait to celebrate you tonight.\n\nAll my love,\n{me}',
      'Happy birthday to my favourite person.\n\nThank you for your laugh, your patience, and the way you make everything better. Here’s to your best year yet.\n\n— {me}',
    ],
  },
  anniversary: {
    label: 'Anniversary',
    subject: 'Happy anniversary, {her}',
    bodies: [
      '{her},\n\n{years} with you and I would choose you again every single time. Thank you for every laugh, every hard day you stayed, and every small moment that turned into a memory.\n\nHappy anniversary.\n{me}',
      'Happy anniversary, love.\n\nI still get that feeling when I see you. Here’s to many more years of us.\n\n— {me}',
    ],
  },
  valentine: {
    label: "Valentine's Day",
    subject: 'Happy Valentine’s Day',
    bodies: [
      '{her},\n\nYou make the everyday feel like a celebration. Today is just an excuse to say it out loud: I love you, and I’m lucky.\n\nHappy Valentine’s Day.\n{me}',
      'Happy Valentine’s Day to the one who has my whole heart.\n\n— {me}',
    ],
  },
  her: {
    label: 'Girlfriend / Wife Day',
    subject: 'Today is your day, {her}',
    bodies: [
      '{her},\n\nApparently there’s a whole day for appreciating you — I think it should be every day. Thank you for being my partner, my best friend, and my calm.\n\nTonight is on me.\n{me}',
      'Just a reminder that you are the best part of my life. Happy day to you, {her}.\n\n— {me}',
    ],
  },
  womens: {
    label: "Women's Day",
    subject: 'Happy Women’s Day, {her}',
    bodies: [
      '{her},\n\nHappy Women’s Day. I admire your strength, your kindness and how hard you work for the things you care about. I’m proud of you — today and always.\n\n{me}',
    ],
  },
  justbecause: {
    label: 'Just because',
    subject: 'Thinking of you',
    bodies: [
      'No reason, no occasion.\n\nJust wanted you to know I’m thinking about you and I’m grateful for you.\n\n— {me}',
      '{her}, you crossed my mind (again). Have the best day.\n\n{me}',
    ],
  },
  sorry: {
    label: 'Apology',
    subject: 'I’m sorry',
    bodies: [
      '{her},\n\nI’m sorry. You deserved better from me, and I want to make it right. Can I take you out tonight so we can talk properly?\n\n{me}',
    ],
  },
};
