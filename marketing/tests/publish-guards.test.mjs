import test from 'node:test';
import assert from 'node:assert/strict';
import { trailerCaption, imageBlockReason } from '../publish/guards.mjs';

const url = 'https://www.youtube.com/watch?v=abcdefghijk';
const post = { post_type: 'trailer', payload: { trailer_url: url } };

test('trailer link is preserved or appended on its own line', () => {
  assert.deepEqual(trailerCaption(post, 'x', `Watch it. ${url}`), { text: `Watch it. ${url}`, reason: null });
  assert.deepEqual(trailerCaption(post, 'x', 'Watch it.'), { text: `Watch it.\n${url}`, reason: null });
});

test('trailer refuses missing URLs and captions that cannot fit the full link', () => {
  assert.match(trailerCaption({ post_type: 'trailer' }, 'x', 'Watch').reason, /no resolvable/);
  assert.match(trailerCaption(post, 'x', 'x'.repeat(260)).reason, /exceeds 280/);
  assert.equal(trailerCaption({ post_type: 'trailer', topic_key: 'trailer:movie:123:abcdefghijk' }, 'x', 'Watch').text, `Watch\n${url}`);
});

test('other posts are unchanged and image guard requires a URL', () => {
  assert.deepEqual(trailerCaption({ post_type: 'question' }, 'x', 'Watch'), { text: 'Watch', reason: null });
  assert.equal(imageBlockReason([]), 'social publication has no image URL');
  assert.equal(imageBlockReason(['']), 'social publication has no image URL');
  assert.equal(imageBlockReason([url]), null);
});
