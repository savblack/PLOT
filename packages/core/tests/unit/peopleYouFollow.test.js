// People you follow (Settings) and directors on a person's page:
// followingList, the Settings row, and dedupedScreenCredits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { followingList } from '../../usePeopleFollows.js';
import { settingsStageBGroups } from '../../settingsStageB.js';
import { dedupedScreenCredits, personWorkCredits } from '../../talentCredits.js';
import { comingUpFromCredits } from '../../peopleFeed.js';
import { titleCast, TITLE_CAST_COUNT } from '../../titleStageB.js';
import { PERSON_ALERTS_ENABLED } from '../../features.js';

test('followingList: by name, one shape for both apps, rows without an id or name dropped', () => {
  const follows = [
    { tmdb_person_id: 2, name: 'Greta Gerwig', profile_path: '/g.jpg', known_for: 'Directing' },
    { tmdb_person_id: 1, name: 'Ayo Edebiri', profile_path: null },
    { tmdb_person_id: '3', name: 'Not a number' },
    { tmdb_person_id: 4, name: '' },
  ];
  assert.deepEqual(followingList(follows), [
    { id: 1, name: 'Ayo Edebiri', profilePath: null, knownFor: null },
    { id: 2, name: 'Greta Gerwig', profilePath: '/g.jpg', knownFor: 'Directing' },
  ]);
  assert.deepEqual(followingList(null), []);
});

test('Settings: People you follow shows a count for members and anyone following, Premium otherwise', () => {
  const row = (following) => settingsStageBGroups({ following }).flatMap(g => g.rows).find(r => r.id === 'following');
  assert.equal(row(null), undefined);
  if (!PERSON_ALERTS_ENABLED) return;
  assert.deepEqual(row({ count: 3, premium: true }), { id: 'following', kind: 'value', label: 'People you follow', value: '3' });
  assert.equal(row({ count: 0, premium: true }).value, '0');
  // A lapsed account that still follows people sees how many, so it can unfollow.
  assert.equal(row({ count: 2, premium: false }).value, '2');
  assert.equal(row({ count: 0, premium: false }).value, 'Premium');
});

test('dedupedScreenCredits: acting plus films directed and series created, newest first, one card per title', () => {
  const credits = {
    cast: [
      { id: 1, media_type: 'movie', title: 'Acted', release_date: '2020-01-01', character: 'Lead' },
      { id: 3, media_type: 'movie', title: 'Both', release_date: '2024-01-01', character: 'Cameo' },
    ],
    crew: [
      { id: 2, media_type: 'movie', title: 'Directed', release_date: '2023-01-01', job: 'Director' },
      { id: 3, media_type: 'movie', title: 'Both', release_date: '2024-01-01', job: 'Director' },
      { id: 4, media_type: 'tv', name: 'Created', first_air_date: '2022-01-01', job: 'Creator' },
      { id: 5, media_type: 'movie', title: 'Produced', release_date: '2025-01-01', job: 'Producer' },
      { id: 6, media_type: 'tv', name: 'Episode', first_air_date: '2025-01-01', job: 'Director' },
    ],
  };
  const out = dedupedScreenCredits(credits);
  assert.deepEqual(out.map(c => c.id), [3, 2, 4, 1]);
  // Acting wins on a title someone both acts in and directs.
  assert.equal(out[0].character, 'Cameo');
  assert.deepEqual(dedupedScreenCredits(null), []);
});

test('personWorkCredits: a director\'s page is their films and series, with Coming up from them too', () => {
  const credits = {
    cast: [
      { id: 10, media_type: 'movie', title: 'Interview', release_date: '2027-02-01', character: 'Himself' },
      { id: 11, media_type: 'tv', name: 'Talk Show', first_air_date: '2027-01-05', character: 'Guest' },
    ],
    crew: [
      { id: 20, media_type: 'movie', title: 'Next Film', release_date: '2027-06-01', job: 'Director' },
      { id: 21, media_type: 'movie', title: 'Old Film', release_date: '2016-11-11', job: 'Director' },
      { id: 22, media_type: 'tv', name: 'Their Series', first_air_date: '2027-03-01', job: 'Creator' },
      { id: 23, media_type: 'movie', title: 'Produced', release_date: '2027-04-01', job: 'Producer' },
    ],
  };
  const work = personWorkCredits(credits, 'Directing');
  assert.deepEqual(dedupedScreenCredits(work).map(c => c.id), [20, 22, 21]);
  assert.deepEqual(comingUpFromCredits(work, '2026-12-24').map(c => [c.tmdbId, c.role]), [[22, 'Creator'], [20, 'Director']]);
  // An actor keeps everything; a director with no directing credit on TMDB too.
  assert.equal(personWorkCredits(credits, 'Acting'), credits);
  const onlyActing = { cast: credits.cast, crew: [] };
  assert.equal(personWorkCredits(onlyActing, 'Directing'), onlyActing);
  assert.equal(personWorkCredits(null, 'Directing'), null);
});

test('titleCast: billed order, TMDB ids from the response, a series role, no repeats, capped', () => {
  const movie = { credits: { cast: [
    { id: 1, name: 'Ana', character: 'Lead', profile_path: '/a.jpg' },
    { id: 1, name: 'Ana', character: 'Double' },
    { name: 'No id' },
    { id: 2, name: 'Ben', character: '', known_for_department: 'Acting' },
  ] } };
  assert.deepEqual(titleCast(movie), [
    { id: 1, name: 'Ana', character: 'Lead', profile_path: '/a.jpg', known_for_department: 'Acting' },
    { id: 2, name: 'Ben', character: null, profile_path: null, known_for_department: 'Acting' },
  ]);
  const series = { aggregate_credits: { cast: [{ id: 3, name: 'Cy', roles: [{ character: 'The Keeper' }] }] } };
  assert.equal(titleCast(series)[0].character, 'The Keeper');
  const many = { credits: { cast: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `P${i}` })) } };
  assert.equal(titleCast(many).length, TITLE_CAST_COUNT);
  assert.deepEqual(titleCast(null), []);
});
