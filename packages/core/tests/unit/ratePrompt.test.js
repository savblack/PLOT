import assert from 'node:assert/strict';
import test from 'node:test';
import { rateTitleCardEntry, ratePromptKey } from '../../ratePrompt.js';
import { RATE_PROMPT } from '../../copy/ratePrompt.js';

// Fixtures only: these ids are never looked up on TMDB.
const now = new Date(2026, 11, 22, 12, 0, 0);
const watched = (id, date, extra = {}) => ({ tmdb_id: id, media_type: 'movie', title: `Title ${id}`, watched_at: date, rating: null, dnf: false, ...extra });

test('the Home rating card asks about the newest title finished in the last three days and not rated', () => {
  const entries = [watched(1, '2026-12-22', { rating: 8 }), watched(2, '2026-12-21'), watched(3, '2026-12-20')];
  assert.equal(rateTitleCardEntry(entries, { dismissed: new Set(), now })?.tmdb_id, 2);
});

test('it skips a did-not-finish, an old title and a dismissed one', () => {
  const entries = [watched(1, '2026-12-22', { dnf: true }), watched(2, '2026-12-21'), watched(3, '2026-12-10')];
  assert.equal(rateTitleCardEntry(entries, { dismissed: new Set([ratePromptKey(entries[1])]), now }), null);
});

test('nothing while their free plan keeps another kind of media, or before dismissals are read', () => {
  const entries = [watched(2, '2026-12-21')];
  assert.equal(rateTitleCardEntry(entries, { readOnly: true, dismissed: new Set(), now }), null);
  assert.equal(rateTitleCardEntry(entries, { now }), null);
});

test('the card copy has no em dashes', () => {
  for (const line of [RATE_PROMPT.cardHint('Watched last night'), RATE_PROMPT.cardRated(4, 'Heat'), RATE_PROMPT.cardUndoLabel('Heat'), RATE_PROMPT.cardError]) {
    assert.doesNotMatch(line, /\u2014/);
  }
  assert.equal(RATE_PROMPT.cardRated(1, 'Heat'), 'Rated Heat 1 star.');
});
