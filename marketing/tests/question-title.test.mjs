import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveQuestionTitle } from '../lib/questionTitle.mjs';

test('existing artwork avoids a TMDB lookup', async () => {
  const title = await resolveQuestionTitle({ payload: { title: { title: 'Film', poster_path: '/poster.jpg' } } }, () => { throw new Error('unexpected fetch'); });
  assert.equal(title.poster_path, '/poster.jpg');
});

test('missing artwork is fetched and merged using the title ID', async () => {
  const title = await resolveQuestionTitle({ payload: { title: { title: 'Film', media_type: 'movie', tmdb_id: 42 } } }, async (path) => {
    assert.equal(path, '/movie/42');
    return { poster_path: '/poster.jpg', backdrop_path: '/backdrop.jpg' };
  });
  assert.equal(title.title, 'Film');
  assert.equal(title.poster_path, '/poster.jpg');
});

test('TV details use name and a tmdb_refs ID', async () => {
  const title = await resolveQuestionTitle({ payload: { title: { name: 'Show', media_type: 'tv' } }, tmdb_refs: [{ id: 77 }] }, async (path) => {
    assert.equal(path, '/tv/77');
    return { name: 'Show', backdrop_path: '/backdrop.jpg' };
  });
  assert.equal(title.title, 'Show');
});

test('no artwork from TMDB still fails', async () => {
  await assert.rejects(resolveQuestionTitle({ payload: { title: { title: 'Film', media_type: 'movie', tmdb_id: 42 } } }, async () => ({})), /artwork/);
});
