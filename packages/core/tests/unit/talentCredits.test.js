// The short biography on a person's page (web and iPhone): talentCredits.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bioSentences, shortBiography } from '../../talentCredits.js';

test('a dot inside a figure does not end the sentence, and no fragment is kept', () => {
  const bio = 'Ana Ruiz is a filmmaker. She has won two awards. Her films have grossed over $1.8 billion worldwide. She lives in Lisbon.';
  assert.equal(shortBiography(bio), 'Ana Ruiz is a filmmaker. She has won two awards. Her films have grossed over $1.8 billion worldwide.');
  assert.ok(!/^\d/.test(bioSentences(bio)[2]));
});

test('titles and initials do not end a sentence', () => {
  assert.deepEqual(bioSentences('Dr. Smith moved to the U.S. in 1990. She trained with J.K. Lee. Then she acted.'), [
    'Dr. Smith moved to the U.S. in 1990.',
    'She trained with J.K. Lee.',
    'Then she acted.',
  ]);
});

test('text after the last full stop is dropped; no full stop at all keeps the text', () => {
  assert.deepEqual(bioSentences('One whole sentence. Then a cut-off frag'), ['One whole sentence.']);
  assert.equal(shortBiography('No full stop here'), 'No full stop here');
  assert.equal(shortBiography(''), '');
  assert.equal(shortBiography('Is it? Yes! Fine. More.'), 'Is it? Yes! Fine.');
});

test('the born-in bracket after the name still comes out', () => {
  assert.equal(shortBiography('Ana Ruiz (born 3 May 1980) is an actor. She sings.'), 'Ana Ruiz is an actor. She sings.');
});

test('no space is left before punctuation', () => {
  assert.equal(
    shortBiography('Ana Coleman (born 1974), known for Night Shift , is an actor . She lives in London.'),
    'Ana Coleman, known for Night Shift, is an actor. She lives in London.',
  );
  assert.deepEqual(bioSentences('Coleman , known for work ; she acts . Then more !'), ['Coleman, known for work; she acts.', 'Then more!']);
});
