import test from 'node:test';
import assert from 'node:assert/strict';
import { comparableTitle, searchMatchesPlacement } from '../../searchMatches.js';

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
