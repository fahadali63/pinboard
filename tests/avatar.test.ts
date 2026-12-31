import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACES, letterColor, PHOTO_MAX, readAvatar } from '../shared/avatar.ts';

test('a picture is only used when it has the right shape', () => {
  for (const f of FACES) assert.deepEqual(readAvatar(f), f);
  const src = 'data:image/jpeg;base64,/9j/4AAQ';
  assert.deepEqual(readAvatar({ k: 'photo', src }), { k: 'photo', src });
  for (const bad of [null, 'x', {}, { k: 'photo', src: 'https://example.com/a.png' }, { k: 'photo', src: 'data:image/svg+xml;base64,PHN2Zz4=' }, { k: 'photo', src: `data:image/jpeg;base64,${'A'.repeat(PHOTO_MAX)}` }, { k: 'letters', text: 'A', color: 'url(x)' }, { ...FACES[0], skin: 'red;background:url(x)' }, { ...FACES[0], hair: 'wings' }]) assert.equal(readAvatar(bad), null);
  assert.deepEqual(readAvatar({ k: 'letters', text: 'ABCDEF', color: 'blue' }), { k: 'letters', text: 'AB', color: 'blue' });
  assert.deepEqual(readAvatar({ ...FACES[0], extras: ['glasses', '<script>'] }), { ...FACES[0], extras: ['glasses'] });
});
test('someone without a picture keeps their colour', () => { assert.equal(letterColor('Ayesha'), letterColor('Ayesha')); assert.ok(new Set(['Ali', 'Bilal', 'Hana', 'Zara', 'Omar', 'Sami'].map(letterColor)).size > 2); });
