// Catalogue for Dates: special days, gift ideas and message templates. Written for anyone,
// whoever they are celebrating. rule: {m,d} fixed date | {m,nth,wd} nth weekday (wd 0 = Sunday, nth -1 = last)

export type Alert = { days: number; time: string };
/** `hijri` days follow the Islamic calendar, so they move about eleven days earlier each year. */
export type DayRule = { m: number; d?: number; nth?: number; wd?: number; hijri?: boolean };
/** Who the person celebrates. "none" hides the couple days. */
export type Partner = 'girlfriend' | 'boyfriend' | 'wife' | 'husband' | 'partner' | 'none';
export type SpecialDay = { id: string; name: string; rule: DayRule; cat: string; for?: Partner[]; key?: boolean; off?: boolean; about: string; idea: string };

export const PARTNERS: Record<Partner, string> = {
  partner: 'Partner', girlfriend: 'Girlfriend', boyfriend: 'Boyfriend', wife: 'Wife', husband: 'Husband', none: 'No partner',
};
const COUPLE: Partner[] = ['girlfriend', 'boyfriend', 'wife', 'husband', 'partner'];
const MARRIED: Partner[] = ['wife', 'husband'];

export const DEFAULT_ALERTS: Alert[] = [
  { days: 3, time: '09:00' },
  { days: 1, time: '21:00' },
  { days: 0, time: '08:00' },
];
export const ALERT_PRESETS: Record<string, Alert[]> = {
  Standard: DEFAULT_ALERTS,
  Gentle: [{ days: 1, time: '20:00' }, { days: 0, time: '08:00' }],
  'Never miss': [{ days: 7, time: '10:00' }, { days: 3, time: '09:00' }, { days: 1, time: '18:00' }, { days: 0, time: '08:00' }],
};

export const SPECIAL_DAYS: SpecialDay[] = [
  { id: 'hug-natl', name: 'National Hugging Day', rule: { m: 1, d: 21 }, cat: 'Fun', about: 'A low-key excuse for extra affection.', idea: 'A long hug and a short note on why they matter to you.' },
  { id: 'spouses', name: 'National Spouses Day', rule: { m: 1, d: 26 }, cat: 'Couples', for: MARRIED, about: 'Celebrates husbands and wives.', idea: 'Cook their favourite meal or plan a quiet dinner out.' },
  { id: 'rose', name: 'Rose Day', rule: { m: 2, d: 7 }, cat: 'Valentine week', for: COUPLE, off: true, about: 'Day 1 of Valentine week.', idea: 'A single rose, or flowers in their favourite colour.' },
  { id: 'promise', name: 'Promise Day', rule: { m: 2, d: 11 }, cat: 'Valentine week', for: COUPLE, off: true, about: 'Day 5 of Valentine week.', idea: 'Write three promises you will actually keep this year.' },
  { id: 'valentine', name: "Valentine's Day", rule: { m: 2, d: 14 }, cat: 'Couples', for: COUPLE, key: true, about: 'Restaurants book out early.', idea: 'Book dinner a week ahead. A handwritten card and one thoughtful gift.' },
  { id: 'womens', name: "International Women's Day", rule: { m: 3, d: 8 }, cat: 'Awareness', about: 'Honours women everywhere.', idea: 'Tell the women in your life what you admire about them.' },
  { id: 'siblings', name: 'Siblings Day', rule: { m: 4, d: 10 }, cat: 'Family', about: 'For brothers and sisters.', idea: 'Send an old photo of the two of you.' },
  { id: 'mothers', name: "Mother's Day", rule: { m: 5, nth: 2, wd: 0 }, cat: 'Family', key: true, about: '2nd Sunday of May in most countries.', idea: 'Call, visit, or send flowers the day before.' },
  { id: 'bff', name: 'National Best Friends Day', rule: { m: 6, d: 8 }, cat: 'Friends', about: 'For the people who always pick up.', idea: 'Recreate a favourite memory or inside joke.' },
  { id: 'fathers', name: "Father's Day", rule: { m: 6, nth: 3, wd: 0 }, cat: 'Family', key: true, about: '3rd Sunday of June in most countries.', idea: 'A meal together, or a call with no rush.' },
  { id: 'friendship', name: 'International Friendship Day', rule: { m: 7, d: 30 }, cat: 'Friends', about: 'UN day for friendship.', idea: 'Message one friend you have lost touch with.' },
  { id: 'girlfriend', name: 'National Girlfriend Day', rule: { m: 8, d: 1 }, cat: 'Couples', for: ['girlfriend'], key: true, about: 'Celebrates girlfriends.', idea: 'A date night of their choosing.' },
  { id: 'wife', name: 'Wife Appreciation Day', rule: { m: 9, nth: 3, wd: 0 }, cat: 'Couples', for: ['wife'], key: true, about: '3rd Sunday of September (US).', idea: 'Take every chore off their plate for the day.' },
  { id: 'boyfriend', name: 'National Boyfriend Day', rule: { m: 10, d: 3 }, cat: 'Couples', for: ['boyfriend'], key: true, about: 'Celebrates boyfriends.', idea: 'Plan the day around something they love.' },
  { id: 'husband', name: 'Husband Appreciation Day', rule: { m: 4, nth: 3, wd: 6 }, cat: 'Couples', for: ['husband'], key: true, about: '3rd Saturday of April (US).', idea: 'Take every chore off their plate for the day.' },
  { id: 'sweetest', name: 'Sweetest Day', rule: { m: 10, nth: 3, wd: 6 }, cat: 'Couples', for: COUPLE, off: true, about: '3rd Saturday of October.', idea: 'A small sweet surprise.' },
  { id: 'mens', name: "International Men's Day", rule: { m: 11, d: 19 }, cat: 'Awareness', about: "Men's health and wellbeing.", idea: 'Check in on the men in your life.' },
  { id: 'eid-fitr', name: 'Eid al-Fitr', rule: { m: 10, d: 1, hijri: true }, cat: 'Holiday', key: true, off: true, about: 'Moves each year. The moon can shift it by a day.', idea: 'New clothes, sweets, and a visit to the people you miss.' },
  { id: 'eid-adha', name: 'Eid al-Adha', rule: { m: 12, d: 10, hijri: true }, cat: 'Holiday', key: true, off: true, about: 'Moves each year. The moon can shift it by a day.', idea: 'Share a meal, and send some to a neighbour.' },
  { id: 'xmaseve', name: 'Christmas Eve', rule: { m: 12, d: 24 }, cat: 'Holiday', off: true, about: 'Turn on if you celebrate.', idea: 'Order gifts two weeks before, shipping gets slow.' },
  { id: 'nye', name: "New Year's Eve", rule: { m: 12, d: 31 }, cat: 'Holiday', about: 'Plan the midnight moment.', idea: 'Make plans early. Call the people you love at midnight.' },
];

export const EVENT_TYPES: Record<string, { label: string }> = {
  birthday: { label: 'Birthday' },
  anniversary: { label: 'Anniversary' },
  milestone: { label: 'Milestone' },
  remembrance: { label: 'Remembrance' },
  other: { label: 'Other' },
};

/** Dates worth tracking, one tap to add. {name} becomes the partner's name when set. */
export const ADD_IDEAS: { title: string; type: string; why: string; couple?: boolean }[] = [
  { title: "{name}'s birthday", type: 'birthday', why: 'Add the birth year to see their age.', couple: true },
  { title: 'Our anniversary', type: 'anniversary', why: 'Relationship, wedding or nikah date.', couple: true },
  { title: 'The day we met', type: 'milestone', why: 'Remembering this one is a quiet superpower.', couple: true },
  { title: "Mum's birthday", type: 'birthday', why: 'The one nobody should forget.' },
  { title: "Dad's birthday", type: 'birthday', why: 'Same as above.' },
  { title: "Best friend's birthday", type: 'birthday', why: 'Easy win, often forgotten.' },
  { title: 'Work anniversary', type: 'milestone', why: 'Celebrate careers, not only birthdays.' },
  { title: 'Graduation day', type: 'milestone', why: 'A proud moment worth remembering.' },
  { title: 'Moved into our home', type: 'milestone', why: 'Your home has a birthday too.' },
  { title: "Pet's birthday", type: 'birthday', why: 'Trust us, this one lands.' },
];

export const GIFT_IDEAS: { cat: string; t: string; d: string; cost: string }[] = [
  { cat: 'Thoughtful', t: 'Letter of 25 reasons', d: 'Handwritten: why they matter to you. Costs nothing, kept forever.', cost: 'Free' },
  { cat: 'Thoughtful', t: 'Photo book of your year', d: 'Your best photos together with short captions.', cost: '$$' },
  { cat: 'Thoughtful', t: 'Recreate a first', d: 'First date, first trip, first meal together. Same place, same order.', cost: '$$' },
  { cat: 'Thoughtful', t: 'Open-when letters', d: '"Open when you are sad, bored, proud, or miss me."', cost: 'Free' },
  { cat: 'Experiences', t: 'Surprise dinner', d: 'The place they keep mentioning.', cost: '$$' },
  { cat: 'Experiences', t: 'Cooking class together', d: 'Learn their favourite cuisine side by side.', cost: '$$' },
  { cat: 'Experiences', t: 'Sunset picnic', d: 'Blanket, their snacks, a speaker, golden hour.', cost: '$' },
  { cat: 'Experiences', t: 'Weekend away', d: 'Plan everything so they only have to pack.', cost: '$$$' },
  { cat: 'Experiences', t: 'Concert or match tickets', d: 'Their favourite artist or team, not yours.', cost: '$$$' },
  { cat: 'Gifts', t: 'Something they mentioned', d: 'Write it in the date notes the moment they say it.', cost: 'Any' },
  { cat: 'Gifts', t: 'Their favourite scent', d: 'Check the bottle they already use.', cost: '$$$' },
  { cat: 'Gifts', t: 'A good watch, wallet or bag', d: 'Something used every day for years.', cost: '$$$' },
  { cat: 'Gifts', t: 'Flowers or a plant', d: 'Order three days ahead.', cost: '$' },
  { cat: 'Low budget', t: 'Breakfast in bed', d: 'Their coffee or tea, made the way they like it.', cost: '$' },
  { cat: 'Low budget', t: 'Coupon book', d: '"You pick the movie", "No chores day", "One massage".', cost: 'Free' },
  { cat: 'Long distance', t: 'Same-meal video date', d: 'Order the same food to both places and eat together on video.', cost: '$$' },
  { cat: 'Long distance', t: 'Midnight call', d: 'Be the first voice they hear at 12:00.', cost: 'Free' },
];

export const TIPS: string[] = [
  'Order gifts three days early. That is when your first alert arrives.',
  "Restaurants book out for Valentine's one to two weeks ahead.",
  'Write gift hints in a date\'s notes the moment someone mentions something.',
  'A handwritten card beats an expensive gift with no card.',
];

/** Message templates. {name} {me} {years} */
export const TEMPLATES: Record<string, { label: string; bodies: string[] }> = {
  birthday: {
    label: 'Birthday',
    bodies: [
      'Happy birthday, {name}.\n\nI hope this year brings you everything you have been working for, and a few good surprises too.\n\n{me}',
      'Happy birthday to one of my favourite people.\n\nThank you for your laugh, your patience and the way you make everything better. Here is to your best year yet.\n\n{me}',
    ],
  },
  anniversary: {
    label: 'Anniversary',
    bodies: [
      '{name},\n\n{years} with you and I would choose you again every time. Thank you for every laugh, every hard day you stayed, and every small moment that became a memory.\n\nHappy anniversary.\n{me}',
      'Happy anniversary.\n\nHere is to many more years of us.\n\n{me}',
    ],
  },
  eid: {
    label: 'Eid',
    bodies: [
      'Eid Mubarak, {name}.\n\nMay this Eid bring you peace, good food and everyone you love around one table.\n\n{me}',
      'Eid Mubarak to you and your family.\n\nI am grateful for you, today and on the ordinary days too.\n\n{me}',
    ],
  },
  valentine: {
    label: "Valentine's Day",
    bodies: [
      '{name},\n\nYou make ordinary days feel like a celebration. Today is an excuse to say it out loud: I love you, and I am lucky.\n\n{me}',
    ],
  },
  thanks: {
    label: 'Thank you',
    bodies: [
      '{name}, thank you. I noticed everything you did, and it meant a lot.\n\n{me}',
    ],
  },
  congrats: {
    label: 'Congratulations',
    bodies: [
      'Congratulations, {name}. You worked hard for this and it shows. Proud of you.\n\n{me}',
    ],
  },
  justbecause: {
    label: 'Just because',
    bodies: [
      'No reason, no occasion.\n\nJust wanted you to know I am thinking about you and grateful for you.\n\n{me}',
    ],
  },
  sorry: {
    label: 'Apology',
    bodies: [
      '{name},\n\nI am sorry. You deserved better from me and I want to make it right. Can we talk properly tonight?\n\n{me}',
    ],
  },
};
