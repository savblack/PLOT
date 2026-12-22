import assert from 'node:assert/strict';
import test from 'node:test';
import { SEARCH_FREE_LIMITS, SEARCH_HISTORY_SHOWN, readSearchAllowance, recentSearchTexts, searchesLeft } from '../../searchRequests.js';
import { describeSearch } from '../../describeSearch.js';
import { configure } from '../../config.js';
import { FAILED_ACTIONS } from '../../actionFailures.js';

test('the free allowance is 5 a day on iPhone and 3 on web', () => {
  assert.deepEqual({ ...SEARCH_FREE_LIMITS }, { ios: 5, web: 3 });
});

test('a database answer reads as an allowance', () => {
  assert.deepEqual(readSearchAllowance({ used: 2, limit: 5, unlimited: false }, 'ios'), { used: 2, limit: 5, unlimited: false });
  assert.deepEqual(readSearchAllowance({ used: 9, limit: null, unlimited: true }, 'web'), { used: 9, limit: null, unlimited: true });
});

test('a malformed answer never reads as unlimited', () => {
  for (const bad of [null, undefined, {}, { unlimited: 'yes' }, { used: -1, limit: 'lots' }, { limit: null }]) {
    assert.deepEqual(readSearchAllowance(bad, 'web'), { used: 0, limit: 3, unlimited: false });
  }
});

test('searches left: counts down to zero, and null when not limited', () => {
  assert.equal(searchesLeft({ used: 0, limit: 5, unlimited: false }), 5);
  assert.equal(searchesLeft({ used: 3, limit: 5, unlimited: false }), 2);
  assert.equal(searchesLeft({ used: 7, limit: 5, unlimited: false }), 0);
  assert.equal(searchesLeft({ used: 7, limit: null, unlimited: true }), null);
});

test('past searches: newest first, each wording once, cut to the list length', () => {
  const rows = ['A funny movie', 'a funny movie ', 'Something tense', '', null, ...Array.from({ length: 12 }, (_, i) => `search ${i}`)]
    .map(request_text => ({ request_text }));
  const texts = recentSearchTexts(rows);
  assert.deepEqual(texts.slice(0, 3), ['A funny movie', 'Something tense', 'search 0']);
  assert.equal(texts.length, SEARCH_HISTORY_SHOWN);
  assert.deepEqual(recentSearchTexts(null), []);
});

// The one path both apps use. `read` and `record` stand in for the rules and
// the database, so nothing here touches the network.
const UNDERSTOOD = { options: { mediaType: 'tv' }, matched: ['type', 'moods'], usedModel: false };
function harness({ read = async () => UNDERSTOOD, answer }) {
  const seen = [];
  const failed = [];
  const recorded = [];
  configure({ onTonightPicker: p => seen.push(p), onActionFailed: p => failed.push(p) });
  const record = async (request) => { recorded.push(request); return answer(request); };
  return { seen, failed, recorded, run: (text, ctx = {}) => describeSearch(text, { platform: 'web', read, record, ...ctx }) };
}
const admitted = (used, limit) => ({ admission: { allowed: true, id: 'r1', threadId: 't1', used, limit, unlimited: limit == null }, error: null });
const reset = () => configure({ onTonightPicker: undefined, onActionFailed: undefined });

test('an understood search is recorded, then counted once, and never by its words', async () => {
  const h = harness({ answer: async () => admitted(2, 3) });
  try {
    const outcome = await h.run('  a funny French show  ', { rerun: true });
    assert.equal(outcome.status, 'ok');
    assert.equal(outcome.text, 'a funny French show');
    assert.deepEqual(h.recorded, [{ platform: 'web', text: 'a funny French show', understood: true, options: UNDERSTOOD.options, usedModel: false, threadId: null }]);
    assert.deepEqual(h.seen, [{ action: 'described', fields: ['type', 'moods'], field_count: 2, used_model: false, media_type: 'tv', platform: 'web', rerun: true, searches_left: 1 }]);
    assert.deepEqual(h.failed, []);
    assert.ok(!JSON.stringify(h.seen).includes('French'), 'the sentence is not sent to analytics');
  } finally { reset(); }
});

test('when the allowance is used the search does not run and no event is sent', async () => {
  const h = harness({ answer: async () => ({ admission: { allowed: false, id: null, threadId: null, used: 3, limit: 3, unlimited: false }, error: null }) });
  try {
    const outcome = await h.run('a funny movie');
    assert.equal(outcome.status, 'limit');
    assert.equal(outcome.request, null);
    assert.equal(outcome.admission.used, 3);
    assert.deepEqual(h.seen, []);
    assert.deepEqual(h.failed, []);
  } finally { reset(); }
});

test('a sentence that cannot be read is kept, uses nothing and is an action_failed', async () => {
  const h = harness({ read: async () => null, answer: async () => admitted(0, 3) });
  try {
    assert.equal((await h.run('what is the weather')).status, 'missed');
    assert.equal(h.recorded.length, 1);
    assert.equal(h.recorded[0].understood, false);
    assert.deepEqual(h.seen, []);
    assert.equal(h.failed.length, 1);
    assert.equal(h.failed[0].action, FAILED_ACTIONS.TONIGHT_DESCRIBE);
    assert.equal(h.failed[0].error_kind, 'no_data');
    assert.ok(!JSON.stringify(h.failed).includes('weather'));
    // Web leaves a plain title search unrecorded.
    assert.equal((await h.run('dune', { keepMissed: false })).status, 'missed');
    assert.equal(h.recorded.length, 1);
    // An empty field is not an attempt.
    assert.equal((await h.run('   ')).status, 'empty');
    assert.equal(h.failed.length, 2);
  } finally { reset(); }
});

test('a failed save is an action_failed and the search still runs', async () => {
  const h = harness({ answer: async () => ({ admission: null, error: { code: 'PGRST202', message: 'no function' } }) });
  try {
    const outcome = await h.run('a funny movie');
    assert.equal(outcome.status, 'ok');
    assert.equal(h.failed.length, 1);
    assert.equal(h.failed[0].action, FAILED_ACTIONS.SEARCH_REQUEST_RECORD);
    assert.equal(h.seen.length, 1);
    assert.equal(h.seen[0].searches_left, null);
  } finally { reset(); }
});

test('the flat daily ceiling stops the search', async () => {
  const h = harness({ answer: async () => ({ admission: null, error: { code: '53400', message: 'search_rate_limited' } }) });
  try {
    assert.equal((await h.run('a funny movie')).status, 'busy');
    assert.deepEqual(h.seen, []);
  } finally { reset(); }
});
