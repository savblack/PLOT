import test from 'node:test';
import assert from 'node:assert/strict';
import { smartListCard, smartListRuleLabel, smartListRuleRows } from '../../smartListStageB.js';
import { defaultSmartListRules, normalizeSmartListRules } from '../../smartLists.js';

// TMDB's fixed genre list (ids are genre ids, not title ids).
const GENRES = [{ id: 35, name: 'Comedy' }, { id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }, { id: 9648, name: 'Mystery' }];
const rules = (change = {}) => normalizeSmartListRules({ ...defaultSmartListRules(), ...change });

test('default rules are two rows: the media and where the titles come from', () => {
  const rows = smartListRuleRows(rules({ source: 'watchlist', mediaType: 'movie' }), { genres: GENRES });
  assert.deepEqual(rows, [
    { rule: 'mediaType', label: 'Media', value: 'Movies' },
    { rule: 'source', label: 'From', value: 'My watchlist' },
  ]);
});

test('a filter has a row only once it is set, in a fixed order', () => {
  const rows = smartListRuleRows(rules({ source: 'discover', mediaType: 'movie', genreIds: [18, 35], minScore: 7, maxRuntime: 120 }), { genres: GENRES });
  assert.deepEqual(rows.map(row => row.rule), ['mediaType', 'source', 'genreIds', 'minScore', 'maxRuntime']);
  assert.equal(rows[2].value, 'Comedy or Drama');
  assert.equal(rows[2].label, 'Genres');
  assert.ok(rows[3].value.includes('7'));
});

test('more than three genres are counted, not listed', () => {
  const rows = smartListRuleRows(rules({ genreIds: [35, 18, 80, 9648] }), { genres: GENRES });
  assert.equal(rows.find(row => row.rule === 'genreIds').value, '4 genres');
});

test('the services rule shows only for someone with services saved', () => {
  const on = rules({ onlyServices: true });
  assert.deepEqual(smartListRuleRows(on, { hasServices: true }).at(-1), { rule: 'onlyServices', label: 'Where to watch', value: 'My services' });
  assert.equal(smartListRuleRows(on, { hasServices: false }).some(row => row.rule === 'onlyServices'), false);
});

test('a rule Stage B does not rename keeps the label of its choices', () => {
  assert.equal(smartListRuleLabel('maxRuntime', rules({ mediaType: 'tv' })), 'Episode length');
  assert.equal(smartListRuleLabel('maxRuntime', rules({ mediaType: 'movie' })), 'Length');
});

test('a card is the name and the rules in a few words; unreadable rules have none', () => {
  const card = smartListCard({ id: 'l1', name: 'Short comedies', rules: rules({ source: 'watchlist', mediaType: 'movie', genreIds: [35] }) }, { catalog: { movie: GENRES }, newCount: 2 });
  assert.deepEqual(card, { id: 'l1', name: 'Short comedies', summary: 'My watchlist · Movies · Comedy', newCount: 2 });
  assert.equal(smartListCard({ id: 'l2', name: 'A manual list', rules: null }), null);
  assert.equal(smartListCard({ id: 'l3', name: 'No genre names', rules: rules({ genreIds: [35] }) }).newCount, 0);
});
