import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readPickerText, pickerRequestFromText, moodsFromAnswer, pickerMoodFields, lengthBudget, cleanPickerText, findPickerService,
  PICKER_TEXT_MAX, PICKER_MOOD_INSTRUCTIONS,
} from '../../pickerFromText.js';
import { defaultPickerOptions, PICKER_RUNTIMES, PICKER_EPISODE_RUNTIMES } from '../../tonightPicker.js';
import { MOODS, MOOD_GENRES, toggleMood, moodOn } from '../../tonightShelves.js';

// A viewer with services and a watchlist, so "on my services" and "from my
// watchlist" can be read. The default request for them: a movie, on my
// services, no kids titles.
const CTX = { hasServices: true, hasWatchlist: true, now: new Date(2026, 11, 16) };
const BASE = defaultPickerOptions(CTX);

/** Only what the sentence changed from the default request. Genre order does not matter. */
function changed(text, ctx = CTX) {
  const { options } = readPickerText(text, ctx);
  const base = defaultPickerOptions(ctx);
  return Object.fromEntries(Object.entries(options)
    .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base[k]))
    .map(([k, v]) => [k, Array.isArray(v) ? [...v].sort((a, b) => a - b) : v]));
}
const genres = (mediaType, ...moods) => [...new Set(moods.flatMap(m => MOOD_GENRES[m][mediaType]))].sort((a, b) => a - b);

// What each sentence should change. Genre ids come from MOOD_GENRES (TMDB's
// fixed genre catalog), never typed here.
const SENTENCES = [
  ['a funny movie under two hours', { genreIds: genres('movie', 'funny'), maxRuntime: 120 }],
  ['scary show', { mediaType: 'tv', genreIds: genres('tv', 'scary') }],
  ['something from the 90s', { era: '1990s' }],
  ['a highly rated Korean thriller', { genreIds: genres('movie', 'gripping'), language: 'ko', minScore: 7 }],
  ['a mini-series I can finish this weekend', { mediaType: 'tv', tvFormat: 'miniseries' }],
  ['a documentary from my watchlist', { genreIds: genres('movie', 'trueStory'), onlyWatchlist: true }],
  ['an animated movie for the kids', { genreIds: genres('movie', 'animated'), hideKids: false }],
  ['a romantic comedy from the 2000s', { genreIds: genres('movie', 'romantic', 'funny'), allMoods: true, era: '2000s' }],
  ['something short and funny', { genreIds: genres('movie', 'funny'), maxRuntime: 90 }],
  ['a classic western', { era: 'classic' }],
  ['new sci-fi show with short episodes', { mediaType: 'tv', genreIds: genres('tv', 'mindBending'), era: 'recent', maxEpisodeRuntime: 30 }],
  ["anything good, doesn't matter where it's streaming", { minScore: 6, onlyServices: false }],
  ['a French drama', { genreIds: genres('movie', 'moving'), language: 'fr' }],
  ['an action movie', { genreIds: genres('movie', 'adventurous') }],
  ['a movie', {}],
  ['under 90 minutes', { maxRuntime: 90 }],
  ['a long epic adventure', { genreIds: genres('movie', 'adventurous') }],
  ['Japanese animation', { genreIds: genres('movie', 'animated'), language: 'ja' }],
  ['anime series', { mediaType: 'tv', genreIds: genres('tv', 'animated'), language: 'ja' }],
  ['a show with a few seasons to binge', { mediaType: 'tv', tvFormat: 'multiSeason' }],
  ['an old black and white film', { era: 'classic' }],
  ['the best horror movies', { genreIds: genres('movie', 'scary'), minScore: 8 }],
  ['a tv comedy with half hour episodes', { mediaType: 'tv', genreIds: genres('tv', 'funny'), maxEpisodeRuntime: 30 }],
  ['thriller or horror from the 2010s', { genreIds: genres('movie', 'gripping', 'scary'), era: '2010s' }],
  ['something on my streaming services', {}],
  ['a true crime docuseries', { mediaType: 'tv', genreIds: genres('tv', 'trueStory') }],
  ['a k-drama', { mediaType: 'tv', language: 'ko' }],
  ['a korean drama', { mediaType: 'tv', language: 'ko' }],
  ['korean dramas', { mediaType: 'tv', language: 'ko' }],
  ['rom-com under an hour and a half', { genreIds: genres('movie', 'romantic', 'funny'), allMoods: true, maxRuntime: 90 }],
  ['a 2h movie rated 8+', { maxRuntime: 120, minScore: 8 }],
  ['something from 1994', { era: '1990s' }],
  ['a movie from 2026', { era: 'recent' }],
  ['a movie over two hours', {}],
  ['a one-season show with 45 minute episodes', { mediaType: 'tv', tvFormat: 'oneSeason', maxEpisodeRuntime: 45 }],
  ['Under 2½ hours, in Spanish', { maxRuntime: 150, language: 'es' }],
  ['a feel-good movie', {}],
  ["what's the weather tomorrow", {}],
];

for (const [text, expected] of SENTENCES) {
  test(`reads "${text}"`, () => {
    assert.deepEqual(changed(text), expected);
  });
}

test('a typed mood sets exactly what its chip sets', () => {
  const words = { funny: 'funny', romantic: 'romantic', gripping: 'gripping', scary: 'scary', moving: 'moving',
    adventurous: 'adventurous', mindBending: 'mind-bending', trueStory: 'true story', animated: 'animated' };
  assert.deepEqual(Object.keys(words).sort(), [...MOODS].sort(), 'every mood chip has a word here');
  for (const mediaType of ['movie', 'tv']) {
    for (const mood of MOODS) {
      const { options, moods } = readPickerText(`a ${words[mood]} ${mediaType === 'tv' ? 'show' : 'movie'}`, CTX);
      assert.deepEqual(moods, [mood]);
      assert.ok(moodOn(mood, options), `${mood} chip is lit for ${mediaType}`);
      assert.deepEqual(options.genreIds, toggleMood(mood, { ...BASE, mediaType }).genreIds);
    }
  }
});

test('a sentence starts from the default request, and only sets length the picker offers', () => {
  for (const [text] of SENTENCES) {
    const { options } = readPickerText(text, CTX);
    // allMoods is optional: set only when two or more moods are typed.
    assert.deepEqual(Object.keys(options).filter(key => key !== 'allMoods').sort(), Object.keys(BASE).sort(), text);
    assert.ok(PICKER_RUNTIMES.includes(options.maxRuntime), text);
    assert.ok(PICKER_EPISODE_RUNTIMES.includes(options.maxEpisodeRuntime), text);
  }
});

test('services and watchlist are only set for a viewer who has them', () => {
  const none = { hasServices: false, hasWatchlist: false };
  assert.equal(readPickerText('a documentary from my watchlist', none).options.onlyWatchlist, false);
  assert.equal(readPickerText('on my services', none).options.onlyServices, false);
  assert.deepEqual(readPickerText('on my services', none).matched, []);
  assert.deepEqual(readPickerText('on my services', CTX).matched, ['where']);
});

test('servicesByDefault: false looks everywhere unless the sentence asks for my services', () => {
  const search = { ...CTX, servicesByDefault: false };
  assert.equal(readPickerText('a funny movie', search).options.onlyServices, false);
  assert.equal(readPickerText('a funny movie on my services', search).options.onlyServices, true);
  // The default is unchanged: the picker starts from the viewer's services.
  assert.equal(readPickerText('a funny movie', CTX).options.onlyServices, true);
});

test('matched names fields, never the words typed', () => {
  const { matched } = readPickerText('a funny French show under 30 minutes from the 90s rated 7+ for kids', CTX);
  assert.deepEqual([...matched].sort(), ['era', 'kids', 'language', 'length', 'moods', 'score', 'type']);
});

test('unread marks words the rules did not understand', () => {
  assert.equal(readPickerText('a funny movie under two hours', CTX).unread, false);
  assert.equal(readPickerText('a movie', CTX).unread, false);
  assert.equal(readPickerText('something to take my mind off things', CTX).unread, true);
  assert.equal(readPickerText('a feel-good movie', CTX).unread, true);
  assert.equal(readPickerText('a classic western', CTX).unread, true);
});

test('lengthBudget rounds up to the next budget and gives up past the longest', () => {
  assert.equal(lengthBudget(100, PICKER_RUNTIMES), 120);
  assert.equal(lengthBudget(90, PICKER_RUNTIMES), 90);
  assert.equal(lengthBudget(20, PICKER_EPISODE_RUNTIMES), 30);
  assert.equal(lengthBudget(200, PICKER_RUNTIMES), null);
  assert.equal(lengthBudget(0, PICKER_RUNTIMES), null);
  assert.equal(lengthBudget(null, PICKER_RUNTIMES), null);
  assert.equal(lengthBudget('abc', PICKER_RUNTIMES), null);
});

test('cleanPickerText trims, flattens and caps', () => {
  assert.equal(cleanPickerText('  a\n funny   movie '), 'a funny movie');
  assert.equal(cleanPickerText('x'.repeat(500)).length, PICKER_TEXT_MAX);
  assert.equal(cleanPickerText(null), '');
});

test('moodsFromAnswer keeps one mood from the list, and only when the model said there was one', () => {
  assert.deepEqual(moodsFromAnswer('{"describesMood":true,"mood":"funny"}'), ['funny']);
  assert.deepEqual(moodsFromAnswer({ describesMood: true, mood: 'scary' }), ['scary']);
  assert.deepEqual(moodsFromAnswer({ describesMood: false, mood: 'scary' }), []);
  assert.deepEqual(moodsFromAnswer({ mood: 'scary' }), []);
  assert.deepEqual(moodsFromAnswer({ describesMood: 'true', mood: 'scary' }), []);
  assert.deepEqual(moodsFromAnswer({ describesMood: true, mood: 'none' }), []);
  assert.deepEqual(moodsFromAnswer({ describesMood: true, mood: 'Titanic' }), []);
  assert.deepEqual(moodsFromAnswer({ describesMood: true, mood: '__proto__' }), []);
  assert.deepEqual(moodsFromAnswer({ describesMood: true, mood: ['funny'] }), []);
  for (const junk of ['not json', '[]', 'null', '"funny"', null, undefined, 7, ['funny']]) {
    assert.deepEqual(moodsFromAnswer(junk), [], String(junk));
  }
});

test('the mood form asks yes or no first, then offers "none" and every mood chip', () => {
  const [gate, mood] = pickerMoodFields();
  assert.equal(pickerMoodFields().length, 2);
  assert.deepEqual([gate.name, gate.kind], ['describesMood', 'bool']);
  assert.deepEqual([mood.name, mood.kind], ['mood', 'choice']);
  assert.deepEqual(mood.choices, ['none', ...MOODS]);
  assert.ok(PICKER_MOOD_INSTRUCTIONS.length > 0);
});

test('the model is asked only when the rules found no mood and words were left over', async () => {
  const calls = [];
  const askModel = async (instructions, prompt, fields) => {
    calls.push({ instructions, prompt, fields });
    return '{"describesMood":true,"mood":"funny"}';
  };
  // The rules found the mood: no question.
  await pickerRequestFromText('a funny movie under two hours', { ...CTX, askModel });
  // Nothing left over: no question.
  await pickerRequestFromText('a movie from the 90s', { ...CTX, askModel });
  assert.equal(calls.length, 0);

  const read = await pickerRequestFromText('  a show to take my mind off things ', { ...CTX, askModel });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].prompt, 'a show to take my mind off things');
  assert.equal(calls[0].instructions, PICKER_MOOD_INSTRUCTIONS);
  assert.deepEqual(calls[0].fields, pickerMoodFields());
  assert.equal(read.usedModel, true);
  assert.equal(read.options.mediaType, 'tv');
  assert.deepEqual(read.options.genreIds, MOOD_GENRES.funny.tv);
  assert.deepEqual([...read.matched].sort(), ['moods', 'type']);
});

test('a model that fails, is missing or says nothing leaves the rules reading', async () => {
  const failing = async () => { throw new Error('ERR_MODEL_FAILED'); };
  const silent = async () => '{"describesMood":false,"mood":"none"}';
  for (const askModel of [failing, silent, null, undefined]) {
    const read = await pickerRequestFromText('a cozy show from the 90s', { ...CTX, askModel });
    assert.equal(read.usedModel, false);
    assert.equal(read.options.era, '1990s');
    assert.deepEqual(read.options.genreIds, []);
    // Nothing the rules understood, and no mood: nothing to act on.
    assert.equal(await pickerRequestFromText("what's the weather tomorrow", { ...CTX, askModel }), null);
  }
  assert.equal(await pickerRequestFromText('   ', CTX), null);
});

test('the examples offered above the keyboard are read by the rules alone, on any phone', async () => {
  const { TONIGHT_PICKER } = await import('../../copy/tonightPicker.js');
  for (const example of TONIGHT_PICKER.describe.suggestions) {
    const read = readPickerText(example, CTX);
    assert.ok(read.moods.length > 0, example);
    assert.equal(read.unread, false, example);
  }
});

// ── What it is about: left-over words as TMDB keywords ──────────────────────

/** A keyword search that knows these names. Ids are stand-ins, not TMDB's. */
const keywordSearch = (known) => {
  const asked = [];
  const find = async (name) => { asked.push(name); return known[name] ?? []; };
  return { find, asked };
};

test('a subject is the words after "about", or left over beside something the rules read', () => {
  const subjects = (text) => readPickerText(text, CTX).subjects;
  assert.deepEqual(subjects('movies about zoos'), ['zoos']);
  assert.deepEqual(subjects('something about zoos'), ['zoos']);
  assert.deepEqual(subjects('tell me about the weather'), ['weather']);
  assert.deepEqual(subjects('dog movies'), ['dog']);
  assert.deepEqual(subjects('a documentary about world war ii under 2 hours'), ['world war ii']);
  assert.deepEqual(subjects('movies with dinosaurs'), ['dinosaurs']);
  // "About" before a length is still a length.
  assert.deepEqual(subjects('a movie about 2 hours long'), []);
});

test('left-over words are not a subject without "about" or anything else read, or after "like"', () => {
  const subjects = (text) => readPickerText(text, CTX).subjects;
  assert.deepEqual(subjects("what's the weather"), []);
  assert.deepEqual(subjects('chess'), []);
  assert.deepEqual(subjects('movies like Jaws'), []);
  assert.deepEqual(subjects('a movie about dogs, like Marley'), ['dogs']);
  // Words a rule read are not read again as a subject.
  assert.deepEqual(subjects('a scary show from the 90s'), []);
});

test('a subject is looked up singular first, and the request carries its keyword ids', async () => {
  const { find, asked } = keywordSearch({ zoo: [11] });
  const request = await pickerRequestFromText('a funny movie about zoos', { ...CTX, findKeywordIds: find });
  assert.deepEqual(asked, ['zoo']);
  assert.deepEqual(request.options.subjects, [{ name: 'zoos', ids: [11] }]);
  assert.deepEqual(request.matched, ['type', 'moods', 'subject']);
  assert.ok(request.options.genreIds.length, 'the mood is kept beside the subject');
});

test('a subject alone is a request; one TMDB has no keyword for is not', async () => {
  const known = keywordSearch({ zoo: [11] });
  const alone = await pickerRequestFromText('something about zoos', { ...CTX, findKeywordIds: known.find });
  assert.deepEqual(alone.matched, ['subject']);

  const none = keywordSearch({});
  assert.equal(await pickerRequestFromText('something about zoos', { ...CTX, findKeywordIds: none.find }), null);
  assert.deepEqual(none.asked, ['zoo', 'zoos']);
  // The rest of the sentence still stands when the subject is unknown.
  const rest = await pickerRequestFromText('a funny movie about zoos', { ...CTX, findKeywordIds: none.find });
  assert.deepEqual(rest.matched, ['type', 'moods']);
  assert.equal(rest.options.subjects, undefined);
});

test('a failed keyword search, or none handed in, is no subject and never rejects', async () => {
  const failing = async () => { throw new Error('offline'); };
  const request = await pickerRequestFromText('movies about zoos', { ...CTX, findKeywordIds: failing });
  assert.deepEqual(request.matched, ['type']);
  const off = await pickerRequestFromText('movies about zoos', { ...CTX, findKeywordIds: null });
  assert.equal(off.options.subjects, undefined);
});

test('a sentence makes at most four keyword searches and sets at most two subjects', async () => {
  const none = keywordSearch({});
  await pickerRequestFromText('movies about zoos, with robots, featuring pirates', { ...CTX, findKeywordIds: none.find });
  assert.equal(none.asked.length, 4);
  const all = keywordSearch({ zoo: [1], robot: [2], pirate: [3] });
  const request = await pickerRequestFromText('movies about zoos, with robots, featuring pirates', { ...CTX, findKeywordIds: all.find });
  assert.deepEqual(request.options.subjects.map(s => s.name), ['zoos', 'robots']);
});

// ── "Like Succession": a title, found by the app's own search ───────────────
// Ids in these results are stand-ins handed to the function, not TMDB's.

test('the words after "like" are a title, cut out so the rules do not read them', () => {
  const read = (text) => readPickerText(text, CTX);
  assert.equal(read('a show like Succession').like, 'succession');
  assert.equal(read('a movie similar to Heat from the 90s').like, 'heat');
  assert.equal(read('shows like Breaking Bad under 45 minutes').like, 'breaking bad');
  // "Good" in the title is not a rating, and the clause after "but" is still read.
  const place = read('something like The Good Place but funny');
  assert.equal(place.like, 'the good place');
  assert.deepEqual(place.matched, ['moods']);
  assert.equal(place.options.minScore, null);
});

test('"like" as a verb, or before words the rules read in full, is not a title', () => {
  const like = (text) => readPickerText(text, CTX).like;
  assert.equal(like("i'd like a funny movie"), null);
  assert.equal(like('i feel like a comedy'), null);
  assert.equal(like('something like a thriller'), null);
  assert.equal(like('a funny movie under 2 hours'), null);
});

test('findPickerTitle takes only an exact name, the asked kind first, then the best known', async () => {
  const { findPickerTitle } = await import('../../pickerFromText.js');
  const results = [
    { id: 1, media_type: 'movie', title: 'Succession', release_date: '2011-05-01', popularity: 2 },
    { id: 2, media_type: 'tv', name: 'Succession', first_air_date: '2018-06-03', popularity: 90 },
    { id: 3, media_type: 'tv', name: 'The Succession Game', first_air_date: '2020-01-01', popularity: 99 },
    { id: 4, media_type: 'person', name: 'Succession' },
  ];
  const client = { search: async () => ({ results }) };
  assert.deepEqual(await findPickerTitle('succession', null, client), { id: 2, mediaType: 'tv', title: 'Succession', year: '2018' });
  assert.equal((await findPickerTitle('succession', 'movie', client)).id, 1);
  assert.equal(await findPickerTitle('the succession', null, client).then(t => t.id), 2);
  assert.equal(await findPickerTitle('succession games', null, client), null);
  // A name before its subtitle counts.
  const rings = { search: async () => ({ results: [{ id: 9, media_type: 'movie', title: 'The Lord of the Rings: The Two Towers', release_date: '2002-12-18', popularity: 5 }] }) };
  assert.equal((await findPickerTitle('lord of the rings', null, rings)).id, 9);
  await assert.rejects(findPickerTitle('succession', null, { search: async () => null }));
});

test('a request takes the kind of the title when no movie or show was said', async () => {
  const off = { findKeywordIds: null };
  const show = { id: 2, mediaType: 'tv', title: 'Succession', year: '2018' };
  const asked = [];
  const findTitle = async (words, prefer) => { asked.push([words, prefer]); return show; };
  const request = await pickerRequestFromText('something funny like Succession under 30 minutes', { ...CTX, ...off, findTitle });
  assert.deepEqual(asked, [['succession', null]]);
  assert.deepEqual(request.options.like, show);
  assert.equal(request.options.mediaType, 'tv');
  // Read again as a show: an episode length and the show's Funny genres.
  assert.equal(request.options.maxEpisodeRuntime, 30);
  assert.equal(request.options.maxRuntime, null);
  assert.deepEqual(request.options.genreIds, MOOD_GENRES.funny.tv);
  assert.deepEqual(request.matched, ['length', 'moods', 'like']);

  // Movie or show said: that kind is asked for first and kept, whatever comes back.
  const said = await pickerRequestFromText('a movie like Succession', { ...CTX, ...off, findTitle });
  assert.deepEqual(asked[1], ['succession', 'movie']);
  assert.equal(said.options.mediaType, 'movie');
  assert.deepEqual(said.options.like, show);
});

test('a title that is not found, or a search that fails or is off, leaves the rest standing', async () => {
  const off = { findKeywordIds: null };
  const none = await pickerRequestFromText('a show like Zzyzx Qqq', { ...CTX, ...off, findTitle: async () => null });
  assert.deepEqual(none.matched, ['type']);
  assert.equal(none.options.like, undefined);
  const failed = await pickerRequestFromText('a show like Succession', { ...CTX, ...off, findTitle: async () => { throw new Error('offline'); } });
  assert.deepEqual(failed.matched, ['type']);
  assert.equal(await pickerRequestFromText('like Succession', { ...CTX, ...off, findTitle: null }), null);
  const alone = await pickerRequestFromText('like Succession', { ...CTX, ...off, findTitle: async () => ({ id: 2, mediaType: 'tv', title: 'Succession', year: '2018' }) });
  assert.deepEqual(alone.matched, ['like']);
});

// ── Places: "set in New York" ───────────────────────────────────────────────

test('"new" in a place name is not the recent era, and "set in" introduces a subject', () => {
  const read = (text) => readPickerText(text, CTX);
  const york = read('movies set in New York');
  assert.equal(york.options.era, 'any');
  assert.deepEqual(york.subjects, ['new york']);
  assert.deepEqual(read('new zealand movies').subjects, ['new zealand']);
  assert.deepEqual(read('a film that takes place in ancient rome').subjects, ['ancient rome']);
  // "New" on its own is still recent, also beside a place.
  assert.equal(read('something new').options.era, 'recent');
  const both = read('a new movie set in new york');
  assert.equal(both.options.era, 'recent');
  assert.deepEqual(both.subjects, ['new york']);
});

test('subjectKeywordIds takes the exact keyword and the ways TMDB files a place, nothing looser', async () => {
  const { subjectKeywordIds, _resetKeywordGenreCache } = await import('../../keywordGenres.js');
  _resetKeywordGenreCache();
  // Stand-in ids, in the order a search might return them.
  const results = {
    paris: [{ id: 1, name: 'pigalle, paris' }, { id: 2, name: 'Paris, France' }, { id: 3, name: 'disneyland paris' }],
    'new york': [{ id: 4, name: 'yonkers, new york' }, { id: 5, name: 'new york city' }, { id: 6, name: 'new york' }],
    dog: [{ id: 7, name: 'police dog' }, { id: 8, name: 'dog' }],
  };
  let calls = 0;
  const client = { searchKeyword: async (q) => { calls += 1; return q in results ? { results: results[q] } : null; } };
  assert.deepEqual(await subjectKeywordIds('Paris', client), [2]);
  assert.deepEqual(await subjectKeywordIds('new york', client), [6, 5]);
  assert.deepEqual(await subjectKeywordIds('dog', client), [8]);
  await subjectKeywordIds('dog', client);
  assert.equal(calls, 3, 'a subject is looked up once a session');
  // A search that fails rejects and is tried again next time.
  await assert.rejects(subjectKeywordIds('zebra', client));
  await assert.rejects(subjectKeywordIds('zebra', client));
  assert.equal(calls, 5);
  _resetKeywordGenreCache();
});

// ── "Like Scary Movie": words the rules can read, that may still be a title ──

test('words after "like" that the rules read in full are offered as a maybe-title only when they look like one', () => {
  const maybe = (text) => readPickerText(text, CTX).maybeLike;
  // A capital or quotes say title; so do two lower-case words that are not a description.
  assert.equal(maybe('movies like Scary Movie'), 'scary movie');
  assert.equal(maybe('movies like scary movie'), 'scary movie');
  assert.equal(maybe('something like It'), 'it');
  assert.equal(maybe('a show like "up"'), 'up');
  // Descriptions: an article, a plural, or one lower-case word.
  assert.equal(maybe('something like a thriller'), null);
  assert.equal(maybe('movies like scary movies'), null);
  assert.equal(maybe('shows like romantic comedies'), null);
  assert.equal(maybe('something like it'), null);
  assert.equal(maybe('like horror'), null);
  // Until a search says otherwise the words stay in the sentence and are read.
  const read = readPickerText('movies like scary movie', CTX);
  assert.equal(read.like, null);
  assert.deepEqual(read.moods, ['scary']);
  // Told it is a title, the reader cuts it out whatever it says.
  const cut = readPickerText('movies like scary movie', { ...CTX, titleAfterLike: true });
  assert.equal(cut.like, 'scary movie');
  assert.deepEqual(cut.moods, []);
});

test('a maybe-title becomes "like" only when the search finds it; otherwise the words are read as before', async () => {
  const off = { findKeywordIds: null };
  const scary = { id: 77, mediaType: 'movie', title: 'Scary Movie', year: '2000' };
  const asked = [];
  const found = await pickerRequestFromText('something like Scary Movie under 2 hours', {
    ...CTX, ...off, findTitle: async (words, prefer) => { asked.push([words, prefer]); return scary; },
  });
  // "Movie" in the title is not "they said movie": the kind is left to the title.
  assert.deepEqual(asked, [['scary movie', null]]);
  assert.deepEqual(found.options.like, scary);
  assert.deepEqual(found.options.genreIds, [], 'the title is not also the Scary mood');
  assert.equal(found.options.maxRuntime, 120);
  assert.deepEqual(found.matched, ['length', 'like']);

  const none = await pickerRequestFromText('something like Scary Movie under 2 hours', { ...CTX, ...off, findTitle: async () => null });
  assert.equal(none.options.like, undefined);
  assert.deepEqual(none.matched, ['type', 'length', 'moods']);
  assert.deepEqual(none.options.genreIds, MOOD_GENRES.scary.movie);

  // A description never reaches the search.
  let searched = 0;
  await pickerRequestFromText('something like a thriller', { ...CTX, ...off, findTitle: async () => { searched += 1; return scary; } });
  assert.equal(searched, 0);
});

test('follow-ups keep the genre and medium, replace a length, and reject empty turns', async () => {
  const first = await pickerRequestFromText('a funny show under 45 minutes');
  const previous = first.options;
  const second = await pickerRequestFromText('under 30 minutes', { previous });
  assert.equal(second.options.mediaType, 'tv');
  assert.deepEqual(second.options.genreIds, previous.genreIds);
  assert.equal(second.options.maxEpisodeRuntime, 30);
  assert.notEqual(previous.maxEpisodeRuntime, 30);
  assert.equal(await pickerRequestFromText('', { previous }), null);
  const movie = await pickerRequestFromText('a movie', { previous });
  assert.equal(movie.options.mediaType, 'movie');
  assert.notDeepEqual(movie.options.genreIds, previous.genreIds);
});

// ── Every mood, decades and a named service (26 Dec 2026) ───────────────────

test('two or more moods typed together mean all of them; "or" means either', () => {
  for (const text of ['funny animated', 'a scary funny movie', 'an animated comedy', 'romantic comedy']) {
    assert.equal(readPickerText(text, CTX).options.allMoods, true, text);
  }
  for (const text of ['a funny movie', 'thriller or horror', 'something funny or scary', 'a gripping movie']) {
    assert.equal(readPickerText(text, CTX).options.allMoods, undefined, text);
  }
});

test('a decade before the 90s is that decade, and "classic" is still everything before 1990', () => {
  assert.equal(readPickerText('an 80s action movie', CTX).options.era, '1980s');
  assert.equal(readPickerText('eighties horror', CTX).options.era, '1980s');
  assert.equal(readPickerText('a 1970s thriller', CTX).options.era, '1970s');
  assert.equal(readPickerText("something from the 60's", CTX).options.era, '1960s');
  assert.equal(readPickerText('a movie from 1985', CTX).options.era, '1980s');
  assert.equal(readPickerText('a movie from 1915', CTX).options.era, 'classic');
  assert.equal(readPickerText('an old western', CTX).options.era, 'classic');
  assert.equal(readPickerText('a 90s comedy', CTX).options.era, '1990s');
});

test('a service named in the sentence is read, and only with "on" when the word means something else', () => {
  const read = (text) => readPickerText(text, CTX);
  assert.equal(read('a romantic comedy on Netflix').service, 'netflix');
  assert.equal(read('netflix comedies').service, 'netflix');
  assert.equal(read('something to watch on hulu').service, 'hulu');
  assert.equal(read('a thriller streaming on max').service, 'max');
  assert.equal(read('a 70s thriller from disney+').service, 'disney');
  assert.equal(read('a movie on prime').service, 'prime');
  // "Apple TV" is a service, not a show.
  assert.equal(read('something on apple tv+').service, 'apple');
  assert.equal(read('something on apple tv+').options.mediaType, 'movie');
  // The same words alone mean something else.
  assert.equal(read('a funny movie under 2 hours max').service, null);
  assert.equal(read('a show to binge').service, null);
  assert.equal(read('a heist movie set in the prime of life').service, null);
  // The service ends a "like" title.
  const like = read('a show like Succession on max');
  assert.equal(like.like, 'succession');
  assert.equal(like.service, 'max');
});

test('findPickerService takes the ids from TMDB\'s provider list, ad tiers included', async () => {
  // Fixture ids fed to a fake client, never real TMDB lookups.
  const asked = [];
  const client = {
    async getWatchProvidersForRegion(type, region) {
      asked.push([type, region]);
      return { results: [
        { provider_id: 501, provider_name: 'Netflix' },
        { provider_id: 502, provider_name: 'Netflix Standard with Ads' },
        { provider_id: 503, provider_name: 'Netflix Kids' },
        { provider_id: 504, provider_name: 'Hulu' },
      ] };
    },
  };
  assert.deepEqual(await findPickerService('netflix', 'tv', { region: 'US', client }), { name: 'Netflix', ids: [501, 502] });
  assert.deepEqual(asked, [['tv', 'US']]);
  assert.equal(await findPickerService('peacock', 'movie', { region: 'US', client }), null);
  await assert.rejects(findPickerService('netflix', 'movie', { region: 'US', client: { async getWatchProvidersForRegion() { return null; } } }));
});

test('a named service the region does not list, or a failed lookup, is left out', async () => {
  const off = { findKeywordIds: null, findTitle: null };
  const found = await pickerRequestFromText('a funny movie on netflix', { ...CTX, ...off, findService: async () => ({ name: 'Netflix', ids: [501] }) });
  assert.deepEqual(found.options.service, { name: 'Netflix', ids: [501] });
  assert.ok(found.matched.includes('service'));
  const none = await pickerRequestFromText('a funny movie on netflix', { ...CTX, ...off, findService: async () => null });
  assert.equal(none.options.service, undefined);
  assert.ok(!none.matched.includes('service'));
  const failed = await pickerRequestFromText('a funny movie on netflix', { ...CTX, ...off, findService: async () => { throw new Error('offline'); } });
  assert.equal(failed.options.service, undefined);
  assert.equal(await pickerRequestFromText('on netflix', { ...CTX, ...off, findService: async () => null }), null);
});
