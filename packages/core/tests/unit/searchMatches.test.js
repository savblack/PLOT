import test from 'node:test';
import assert from 'node:assert/strict';
import {
  comparableTitle, readSearchMatchesWithModel, searchMatchesAsksModel, searchMatchesLiftedByModel, searchMatchesPlacement, searchMatchesView,
} from '../../searchMatches.js';
import { PICKER_MOOD_INSTRUCTIONS } from '../../pickerFromText.js';
import { pickKind } from '../../onboardingPick5.js';

// What a search by name really returns for a sentence: titles that share a
// word with it, none of them the thing asked for.
const JUNK = ['American Film', 'Goku', 'Waldara Answers', 'THE ENEMY INSIDE'];

test('comparableTitle ignores case, punctuation, accents and a leading article', () => {
  assert.equal(comparableTitle('The LEGO Movie'), 'lego movie');
  assert.equal(comparableTitle('  the lego movie '), 'lego movie');
  assert.equal(comparableTitle('Amélie'), 'amelie');
  assert.equal(comparableTitle('Mr. & Mrs. Smith'), 'mr and mrs smith');
  assert.equal(comparableTitle('A'), 'a');
});

test('a sentence that reads as a request leads with the matches', () => {
  for (const text of ['a funny movie under 2 hours', 'a scary show from the 90s', 'french films', 'funny movies for the kids']) {
    assert.equal(searchMatchesPlacement(text, JUNK), 'lead', text);
    assert.equal(searchMatchesPlacement(text, []), 'lead', text);
  }
});

test('a sentence the rules read too little of draws nothing extra', () => {
  // One thing read, with words left over.
  for (const text of ['something tense for a rainy sunday', 'a cozy show to fall asleep to']) {
    assert.equal(searchMatchesPlacement(text, JUNK), 'none', text);
  }
  // Two things read, but neither says what is wanted: "movie" and "the whole
  // family" (the rules do not read "feel-good"). What that draws is whatever
  // is popular, so it is not drawn.
  assert.equal(searchMatchesPlacement('a feel-good movie the whole family can watch', JUNK), 'none');
  assert.equal(searchMatchesPlacement('kids', JUNK), 'none');
});

test('a title is a title, whatever it reads as', () => {
  const found = {
    'Scary Movie': ['Scary Movie', 'Scary Movie 2', 'Scary Movie 3'],
    'The Lego Movie': ['The LEGO Movie', 'The Lego Movie 2: The Second Part'],
    'Funny Girl': ['Funny Girl', 'Funny Lady'],
    Succession: ['Succession'],
    Barbie: ['Barbie', 'Barbie as Rapunzel'],
    dune: ['Dune', 'Dune: Part Two'],
  };
  for (const [text, titles] of Object.entries(found)) {
    assert.equal(searchMatchesPlacement(text, titles), 'none', text);
    assert.equal(searchMatchesPlacement(text.toLowerCase(), titles), 'none', text);
  }
  // "Scary Movie" is the one the rules read in full (a scary movie). Only the
  // title found by that name holds the matches back.
  assert.equal(searchMatchesPlacement('scary movie', ['Scary Movie 2']), 'below');
  assert.equal(searchMatchesPlacement('scary movie', []), 'lead');
  // The others fail the bar by themselves: one thing read, a word left over.
  for (const text of ['The Lego Movie', 'Funny Girl', 'Succession', 'Barbie', 'dune']) {
    assert.equal(searchMatchesPlacement(text, []), 'none', text);
  }
});

test('one thing read with nothing left over is enough, when it says what is wanted', () => {
  assert.equal(searchMatchesPlacement('something funny', JUNK), 'lead');
  assert.equal(searchMatchesPlacement('movies', JUNK), 'none');
  assert.equal(searchMatchesPlacement('a show', JUNK), 'none');
});

test('titles that hold the words keep their place above the matches', () => {
  assert.equal(searchMatchesPlacement('horror', ['The Rocky Horror Picture Show', 'Horror Express']), 'below');
  assert.equal(searchMatchesPlacement('horror', ['Horror']), 'none');
  assert.equal(searchMatchesPlacement('horror', JUNK), 'lead');
});

test('nothing typed, nothing drawn', () => {
  assert.equal(searchMatchesPlacement('', JUNK), 'none');
  assert.equal(searchMatchesPlacement('   ', JUNK), 'none');
  assert.equal(searchMatchesPlacement(null, JUNK), 'none');
});

test('"shows like Severance" reads as a request for titles like it', () => {
  assert.equal(searchMatchesPlacement('shows like severance', JUNK), 'lead');
  assert.equal(searchMatchesPlacement('movies like Arrival', JUNK), 'lead');
  // A title with "like" in its name is still that title.
  assert.equal(searchMatchesPlacement('Girls Like Us', ['Girls Like Us']), 'none');
});

test('two moods, a decade or a service in the words still read as a request', () => {
  for (const text of ['funny animated', 'an 80s action movie', 'a funny movie on netflix']) {
    assert.equal(searchMatchesPlacement(text, JUNK), 'lead', text);
  }
  // A service name alone is a narrowing, not a request.
  assert.equal(searchMatchesPlacement('netflix', JUNK), 'none');
});

// The launch email's search. What a search by name returns for it: titles
// with "80s" in the name, none of them horror on Netflix.
const EIGHTIES = '80s horror on Netflix';
const EIGHTIES_NAMED = ['That 80s Show', 'The 80s: The Decade That Made Us', 'Totally 80s', 'I Love the 80s'];

test('"80s horror on Netflix" leads with the matches, whatever has "80s" in its name', () => {
  assert.equal(searchMatchesPlacement(EIGHTIES, EIGHTIES_NAMED), 'lead');
  assert.equal(searchMatchesPlacement(EIGHTIES, []), 'lead');
});

const byName = { all: 8, movie: 2, tv: 6, anime: 0, book: 0, game: 0 };
const fits = [
  { id: -1, media_type: 'movie', genre_ids: [27] },
  { id: -2, media_type: 'movie', genre_ids: [27] },
  { id: -3, media_type: 'tv', genre_ids: [27] },
];

test('matches that go first: the chips count them and the results by name wait behind the link', () => {
  const view = searchMatchesView({ placement: 'lead', loading: false, items: fits }, { byName, kindOf: pickKind });
  assert.equal(view.matchesFirst, true);
  assert.equal(view.byNameHidden, true);
  assert.deepEqual(view.counts, { all: 3, movie: 2, tv: 1, anime: 0, book: 0, game: 0 });
});

test('opened, the results by name are shown and counted with the matches', () => {
  const view = searchMatchesView({ placement: 'lead', loading: false, items: fits }, { byName, byNameOpen: true, kindOf: pickKind });
  assert.equal(view.byNameHidden, false);
  assert.deepEqual(view.counts, { all: 11, movie: 4, tv: 7, anime: 0, book: 0, game: 0 });
});

test('opened while books and games are still loading by name: those chips stay without a number', () => {
  const view = searchMatchesView({ placement: 'lead', loading: false, items: fits }, { byName: { ...byName, book: null, game: null }, byNameOpen: true, kindOf: pickKind });
  assert.deepEqual(view.counts, { all: 11, movie: 4, tv: 7, anime: 0, book: null, game: null });
});

test('matches still loading first: the results by name stay hidden and the chips show no numbers', () => {
  const view = searchMatchesView({ placement: 'lead', loading: true, items: [] }, { byName, kindOf: pickKind });
  assert.equal(view.byNameHidden, true);
  assert.equal(view.counts, null);
});

test('a title search, or no matches, keeps the results by name and their counts', () => {
  const cases = [
    null,
    { placement: 'below', loading: false, items: fits },
    { placement: 'none', loading: false, items: [] },
    // The matches came back empty: the page is the results by name again.
    { placement: 'lead', loading: false, items: [] },
  ];
  for (const matches of cases) {
    const view = searchMatchesView(matches, { byName, kindOf: pickKind });
    assert.equal(view.matchesFirst, false, JSON.stringify(matches));
    assert.equal(view.byNameHidden, false);
    assert.equal(view.counts, byName);
  }
});

// ── The iPhone's own model ──────────────────────────────────────────────────

test('the model is asked only about three words or more that the rules could not read in full', () => {
  // Words left over and no mood found: its mood would be used.
  assert.equal(searchMatchesAsksModel('a cozy show to fall asleep to'), true);
  assert.equal(searchMatchesAsksModel('an 80s movie for a school night'), true);
  // A mood found, but too little read to show: it may lift it.
  assert.equal(searchMatchesAsksModel('something tense for a rainy sunday'), true);
  // Read well enough, with a mood: its answer would change nothing, so the rules draw at once.
  assert.equal(searchMatchesAsksModel('something short and funny for a school night'), false);
  // Read in full by the rules: nothing left for the model.
  assert.equal(searchMatchesAsksModel('80s horror on Netflix'), false);
  assert.equal(searchMatchesAsksModel('a movie for date night'), false);
  // Short: almost always a name being typed.
  assert.equal(searchMatchesAsksModel('inception'), false);
  assert.equal(searchMatchesAsksModel('the office'), false);
  assert.equal(searchMatchesAsksModel(''), false);
  assert.equal(searchMatchesAsksModel(null), false);
});

test('a mood from the model lifts a sentence the rules read too little of', () => {
  assert.equal(searchMatchesPlacement('a cozy show to fall asleep to', JUNK), 'none');
  assert.equal(searchMatchesPlacement('a cozy show to fall asleep to', JUNK, { modelMoods: ['funny'] }), 'lead');
  assert.equal(searchMatchesPlacement('something tense for a rainy sunday', [], { modelMoods: ['gripping'] }), 'lead');
  // No mood from the model: the rules' answer stands.
  assert.equal(searchMatchesPlacement('a cozy show to fall asleep to', JUNK, { modelMoods: [] }), 'none');
});

test('a reading that needed the model never goes under a title, or past one', () => {
  // A name half typed, which the model calls scary: titles hold the words, so nothing extra.
  assert.equal(searchMatchesPlacement('the walking dead', ['The Walking Dead', 'Fear the Walking Dead'], { modelMoods: ['scary'] }), 'none');
  assert.equal(searchMatchesPlacement('the walking', ['The Walking Dead'], { modelMoods: ['scary'] }), 'none');
  // The title exactly: still only the title.
  assert.equal(searchMatchesPlacement('Scary Movie', ['Scary Movie'], { modelMoods: ['scary'] }), 'none');
});

test('lifted by the model: only when the rules alone would not show it and the model found a mood', () => {
  assert.equal(searchMatchesLiftedByModel('a cozy show to fall asleep to', ['funny']), true);
  assert.equal(searchMatchesLiftedByModel('something tense for a rainy sunday', ['gripping']), true);
  assert.equal(searchMatchesLiftedByModel('a cozy show to fall asleep to', []), false);
  assert.equal(searchMatchesLiftedByModel('a cozy show to fall asleep to'), false);
  // The rules read these well enough on their own: their subjects stand.
  assert.equal(searchMatchesLiftedByModel('a scary show about high school', ['scary']), false);
  assert.equal(searchMatchesLiftedByModel('an 80s movie for a school night', ['funny']), false);
  assert.equal(searchMatchesLiftedByModel('', ['funny']), false);
});

test('the model never takes away what the rules read', () => {
  assert.equal(searchMatchesPlacement('80s horror on Netflix', EIGHTIES_NAMED, { modelMoods: [] }), 'lead');
  assert.equal(searchMatchesPlacement('horror', ['The Rocky Horror Picture Show'], { modelMoods: ['scary'] }), 'below');
});

test('the model is asked the mood question and its mood is kept', async () => {
  let asked = null;
  const reply = '{"describesMood":true,"mood":"funny"}';
  const read = await readSearchMatchesWithModel('  a cozy show to fall asleep to ', async (instructions, prompt, fields) => {
    asked = { instructions, prompt, fields: fields.map(field => field.name) };
    return reply;
  });
  assert.deepEqual(read, { outcome: 'answered', moods: ['funny'], reply });
  assert.deepEqual(asked, { instructions: PICKER_MOOD_INSTRUCTIONS, prompt: 'a cozy show to fall asleep to', fields: ['describesMood', 'mood'] });
});

test('no mood, an answer that is not a mood, or a failing model reads as nothing', async () => {
  const none = await readSearchMatchesWithModel('what is the weather today', async () => ({ describesMood: false, mood: 'none' }));
  assert.deepEqual(none, { outcome: 'no_mood', moods: [], reply: null });
  const junk = await readSearchMatchesWithModel('a cozy show to fall asleep to', async () => '{"describesMood":true,"mood":"Watch Barbie"}');
  assert.deepEqual(junk, { outcome: 'no_mood', moods: [], reply: null });
  const garbled = await readSearchMatchesWithModel('a cozy show to fall asleep to', async () => 'not json');
  assert.deepEqual(garbled, { outcome: 'no_mood', moods: [], reply: null });
  const failed = await readSearchMatchesWithModel('a cozy show to fall asleep to', async () => { throw new Error('ERR_MODEL_FAILED'); });
  assert.deepEqual(failed, { outcome: 'failed', moods: [], reply: null });
  // Throwing before it even returns a promise.
  const threw = await readSearchMatchesWithModel('a cozy show to fall asleep to', () => { throw new Error('ERR_MODEL_UNAVAILABLE'); });
  assert.deepEqual(threw, { outcome: 'failed', moods: [], reply: null });
});

test('a model that is too slow is not waited for, and its late answer is dropped', async () => {
  let finish;
  const started = Date.now();
  const read = await readSearchMatchesWithModel('a cozy show to fall asleep to', () => new Promise((resolve, reject) => { finish = { resolve, reject }; }), { timeoutMs: 20 });
  assert.deepEqual(read, { outcome: 'timeout', moods: [], reply: null });
  assert.ok(Date.now() - started < 1000);
  // A late failure is not an unhandled rejection.
  finish.reject(new Error('late'));
  await new Promise(resolve => setTimeout(resolve, 5));
});

test('no model, or nothing typed: the model is not asked', async () => {
  assert.deepEqual(await readSearchMatchesWithModel('a cozy show to fall asleep to', null), { outcome: 'skipped', moods: [], reply: null });
  let called = false;
  assert.deepEqual(await readSearchMatchesWithModel('   ', async () => { called = true; }), { outcome: 'skipped', moods: [], reply: null });
  assert.equal(called, false);
});
