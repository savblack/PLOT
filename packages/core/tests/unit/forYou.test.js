import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildForYouFeed, emptyForYouPrefs, filterForYou, forYouMeta, hideCard, isPersonalPick, noteMove, notForMeChips,
  parseForYouPrefs, serialiseForYouPrefs, showFewerKind, showLessGenre, showSwipeHint, stageBLanding, starsByTitle,
  SWIPE_HINT_MOVES, tasteTags, unhideCard,
} from '../../forYou.js';
import { FOR_YOU } from '../../copy/forYou.js';

// Made-up titles: negative ids are not TMDB ids.
const t = (id, extra = {}) => ({ id, media_type: 'movie', title: `T${id}`, poster_path: '/p.jpg', genre_ids: [18], ...extra });

test('prefs survive a round trip and bad values', () => {
  assert.deepEqual(parseForYouPrefs(null), emptyForYouPrefs());
  assert.deepEqual(parseForYouPrefs('nope'), emptyForYouPrefs());
  let prefs = hideCard(emptyForYouPrefs(), 'movie:-1');
  prefs = showLessGenre(prefs, 18);
  prefs = showFewerKind(prefs, 'anime');
  prefs = noteMove(prefs);
  assert.deepEqual(parseForYouPrefs(serialiseForYouPrefs(prefs)), { hidden: ['movie:-1'], lessGenres: [18], fewerKinds: ['anime'], moves: 1 });
  assert.equal(hideCard(prefs, 'movie:-1'), prefs);
});

test('undo brings a card back with what its chips added', () => {
  let prefs = hideCard(emptyForYouPrefs(), 'movie:-1');
  prefs = showLessGenre(showLessGenre(prefs, 18), 35);
  prefs = unhideCard(prefs, 'movie:-1', { genre: 18 });
  assert.deepEqual(prefs.hidden, []);
  assert.deepEqual(prefs.lessGenres, [35]);
});

test('the swipe hint stops after three moves', () => {
  let prefs = emptyForYouPrefs();
  for (let i = 0; i < SWIPE_HINT_MOVES; i += 1) { assert.equal(showSwipeHint(prefs), true); prefs = noteMove(prefs); }
  assert.equal(showSwipeHint(prefs), false);
  assert.equal(noteMove(prefs), prefs);
});

test('personal picks lead, trending follows, nothing owned or hidden is dealt', () => {
  const cards = buildForYouFeed({
    forYou: [t(-1, { _because: 'Seed' }), t(-2)],
    because: { seed: { title: 'Other' }, items: [t(-1), t(-3, { media_type: 'tv' })] },
    trending: [t(-4), t(-5), t(-6, { poster_path: null }), t(-7, { media_type: 'tv', genre_ids: [16], original_language: 'ja' })],
    owned: new Set(['movie:-4']),
    prefs: hideCard(emptyForYouPrefs(), 'movie:-5'),
    starsByTitle: new Map([['Seed', 5]]),
  });
  assert.deepEqual(cards.map(c => c.key), ['movie:-1', 'movie:-2', 'tv:-3', 'tv:-7']);
  assert.deepEqual(cards[0].reason, { type: 'watched', title: 'Seed', stars: 5 });
  assert.deepEqual(cards[1].reason, { type: 'trending', kind: 'movie' });
  assert.deepEqual(cards[2].reason, { type: 'watched', title: 'Other', stars: 0 });
  assert.equal(cards[3].kind, 'anime');
  assert.equal(isPersonalPick(cards[0]), true);
  assert.equal(isPersonalPick(cards[3]), false);
  assert.deepEqual(filterForYou(cards, 'anime').map(c => c.key), ['tv:-7']);
  assert.equal(filterForYou(cards, 'all'), cards);
});

test('saved titles are the signal before there is history', () => {
  const cards = buildForYouFeed({ saved: { titles: ['A', 'B'], items: [t(-1)] }, trending: [t(-2)] });
  assert.deepEqual(cards[0].reason, { type: 'saved', titles: ['A', 'B'] });
  assert.equal(FOR_YOU.reason.saved(['A', 'B']), 'Because you saved A and B');
});

test('"show less" moves cards back, it never empties the feed', () => {
  const prefs = showFewerKind(showLessGenre(emptyForYouPrefs(), 35), 'anime');
  const cards = buildForYouFeed({
    trending: [t(-1, { genre_ids: [35] }), t(-2, { media_type: 'tv', genre_ids: [16], original_language: 'ja' }), t(-3)],
    prefs,
  });
  assert.deepEqual(cards.map(c => c.key), ['movie:-3', 'movie:-1', 'tv:-2']);
});

test('stars come from the best rating of each title', () => {
  const stars = starsByTitle([{ title: 'A', rating: 10 }, { title: 'A', rating: 6 }, { title: 'B', rating: null }, { title: 'C', rating: 7 }]);
  assert.equal(stars.get('A'), 5);
  assert.equal(stars.has('B'), false);
  assert.equal(stars.get('C'), 4);
  assert.equal(FOR_YOU.reason.watched('A', 5), 'Because you rated A ★★★★★');
  assert.equal(FOR_YOU.reason.watched('A', 0), 'Because you watched A');
  assert.equal(FOR_YOU.why.watched('A', 5), 'You rated A five stars.');
});

test('the meta line reads year, length, genre', () => {
  const opts = { seasons: FOR_YOU.seasons, episodes: FOR_YOU.episodes, genreNames: new Map([[18, 'Drama']]) };
  const [film, show, anime] = buildForYouFeed({ trending: [
    t(-1, { release_date: '2023-06-01' }),
    t(-2, { media_type: 'tv', first_air_date: '2017-12-01' }),
    t(-3, { media_type: 'tv', first_air_date: '2023-09-01', genre_ids: [16], original_language: 'ja' }),
  ] });
  assert.deepEqual(forYouMeta(film, { ...opts, details: { runtime: 106, genres: [{ name: 'Romance' }] } }), ['2023', '1h 46m', 'Romance']);
  assert.deepEqual(forYouMeta(show, { ...opts, details: { number_of_seasons: 3 } }), ['2017', '3 seasons', 'Drama']);
  assert.deepEqual(forYouMeta(anime, { ...opts, details: { number_of_episodes: 28, number_of_seasons: 1 } }), ['2023', '28 episodes']);
  assert.deepEqual(forYouMeta(film, opts), ['2023', 'Drama']);
});

test('taste tags are the most common genres', () => {
  const names = new Map([[18, 'Drama'], [35, 'Comedy'], [9648, 'Mystery']]);
  assert.deepEqual(tasteTags([{ genre_ids: [18, 35] }, { genre_ids: [18] }, { genre_ids: [9648, 99] }, {}], names, 2), ['Drama', 'Comedy']);
  assert.deepEqual(tasteTags([], names), []);
});

test('Not for me offers the genre and the kind', () => {
  const [card] = buildForYouFeed({ trending: [t(-1, { genre_ids: [99, 18] })] });
  assert.deepEqual(notForMeChips(card, new Map([[18, 'Drama']])), { genre: { id: 18, name: 'Drama' }, kind: 'movie' });
  assert.equal(notForMeChips(card, new Map()).genre, null);
  assert.equal(FOR_YOU.hidden.lessGenre('Drama'), 'Less drama');
  assert.equal(FOR_YOU.hidden.fewerKind('movie'), 'Fewer movies');
  assert.equal(FOR_YOU.hidden.fewerKind('tv'), 'Fewer TV shows');
});

test('landing: Home when Up next has something, otherwise For You', () => {
  assert.equal(stageBLanding({ upNextCount: 2 }), 'home');
  assert.equal(stageBLanding({ upNextCount: 0 }), 'for-you');
});

test('For You copy has no em dashes', () => {
  const walk = (value) => {
    if (typeof value === 'string') assert.ok(!value.includes('—'), value);
    else if (typeof value === 'function') { try { walk(value(['A', 'B'], 3, 2)); } catch { /* shaped for other arguments */ } }
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(FOR_YOU);
});

test('firstSentence keeps one sentence and cuts a long one at a word', async () => {
  const { firstSentence } = await import('../../forYou.js');
  assert.equal(firstSentence('Two friends meet again.  Years pass.'), 'Two friends meet again.');
  assert.equal(firstSentence(null), '');
  assert.equal(firstSentence('No full stop here'), 'No full stop here');
  const long = firstSentence(`${'word '.repeat(60)}end.`, 40);
  assert.ok(long.length <= 41 && long.endsWith('…') && !long.includes(' …'));
});

test('every For You string resolves (a mistyped import would leave one undefined)', () => {
  const walk = (value, path) => {
    assert.notEqual(value, undefined, path);
    if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`);
  };
  walk(FOR_YOU, 'FOR_YOU');
});
