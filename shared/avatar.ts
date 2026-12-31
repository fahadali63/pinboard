// Someone's picture: a photo, a drawn face, letters or a pattern. Small enough to travel with the profile.

export const SKIN = ['#ffe0c7', '#f3c9a5', '#d99b6c', '#b9764a', '#8a5233', '#5f3622'] as const;
export const HAIR = ['long', 'straight', 'bun', 'pony', 'curls', 'short', 'crop', 'cap', 'scarf', 'none'] as const;
export const HAIR_COLORS = ['#17131f', '#5a2b1b', '#c4682b', '#8d93b5', '#b32454', '#2a3bb5', '#ffb21f', '#bf2418'] as const;
export const TOPS = ['#2a3bb5', '#0c6b42', '#192268', '#f09a00', '#b32454', '#44392a', '#0b5f8f', '#ffb21f'] as const;
export const BACKS = ['#b6dff8', '#ffcb57', '#fbc9d6', '#b5e8cb', '#d9cff9', '#eadfc8', '#faeb93', '#86c8f1'] as const;
export const LETTER_COLORS = ['peach', 'green', 'blue', 'yellow', 'lilac', 'sand'] as const;
export const EXTRAS = ['glasses', 'earrings', 'beard'] as const;

export type Face = { k: 'face'; hair: string; hairColor: string; skin: string; top: string; back: string; extras: string[] };
export type Avatar = Face | { k: 'photo'; src: string } | { k: 'letters'; text: string; color: string } | { k: 'dots'; n: number };

const face = (hair: string, hairColor: string, skin: string, top: string, back: string, ...extras: string[]): Face => ({ k: 'face', hair, hairColor, skin, top, back, extras });
export const FACES: readonly Face[] = [
  face('long', '#17131f', SKIN[2], '#2a3bb5', '#b6dff8', 'earrings'), face('short', '#17131f', SKIN[3], '#0c6b42', '#ffcb57', 'beard'),
  face('scarf', '#2a3bb5', SKIN[2], '#192268', '#fbc9d6'), face('curls', '#17131f', SKIN[4], '#f09a00', '#b5e8cb', 'glasses'),
  face('bun', '#5a2b1b', SKIN[0], '#b32454', '#d9cff9'), face('cap', '#bf2418', SKIN[3], '#192268', '#eadfc8'),
  face('straight', '#17131f', SKIN[4], '#b32454', '#faeb93', 'earrings'), face('crop', '#8d93b5', SKIN[2], '#44392a', '#d9cff9', 'beard', 'glasses'),
  face('scarf', '#ffb21f', SKIN[5], '#b32454', '#b5e8cb'), face('crop', '#c4682b', SKIN[1], '#0b5f8f', '#fbc9d6'),
  face('pony', '#17131f', SKIN[3], '#ffb21f', '#86c8f1', 'glasses'), face('bun', '#8d93b5', SKIN[2], '#0c6b42', '#ffcb57', 'earrings'),
];

/** The same colour for the same person, everywhere. */
export const letterColor = (seed: string) => { let h = 0; for (const c of seed) h = (h * 31 + c.codePointAt(0)!) >>> 0; return LETTER_COLORS[h % LETTER_COLORS.length]; };

const HEX = /^#[0-9a-f]{6}$/;
export const PHOTO_MAX = 60_000;
/** What came from another person's account is only used when it has the right shape. */
export function readAvatar(x: unknown): Avatar | null {
  const a = x as Record<string, unknown> | null;
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'photo') return typeof a.src === 'string' && a.src.length <= PHOTO_MAX && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(a.src) ? { k: 'photo', src: a.src } : null;
  if (a.k === 'letters') return typeof a.text === 'string' && (LETTER_COLORS as readonly unknown[]).includes(a.color) ? { k: 'letters', text: [...a.text].slice(0, 2).join(''), color: a.color as string } : null;
  if (a.k === 'dots') return { k: 'dots', n: Math.abs(Math.trunc(Number(a.n) || 0)) % 4 };
  if (a.k !== 'face') return null;
  const ok = (HAIR as readonly unknown[]).includes(a.hair) && [a.hairColor, a.skin, a.top, a.back].every((c) => typeof c === 'string' && HEX.test(c)) && Array.isArray(a.extras);
  return ok ? { k: 'face', hair: a.hair as string, hairColor: a.hairColor as string, skin: a.skin as string, top: a.top as string, back: a.back as string, extras: (a.extras as unknown[]).filter((e): e is string => (EXTRAS as readonly unknown[]).includes(e)) } : null;
}
