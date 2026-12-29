import test from 'node:test';
import assert from 'node:assert/strict';
import {
  episodeTickPlan, splitTitleOffers, titleDateLabel, titleDetailRows, titleEpisodeRows, titleFacts,
  titleInTheaters, titleOpeningSeason, titleSeasonNumbers, titleStageBKind, titleStatus, titleStatusChoices, titleTrailerKey, titleTrailerKeys, titleWriting,
  titleWritingBoxes,
} from '../../titleStageB.js';

// Made-up titles and services: negative ids are not TMDB ids.
const movie = {
  title: 'Salt Flats', release_date: '2024-03-01', runtime: 166, status: 'Released', original_language: 'en',
  genres: [{ id: 878, name: 'Science Fiction' }],
  credits: { crew: [{ job: 'Director', name: 'A. Director' }, { job: 'Writer', name: 'A. Writer' }, { job: 'Director', name: 'A. Director' }] },
};
const show = { name: 'Night Office', first_air_date: '2022-02-18', number_of_seasons: 2, number_of_episodes: 19, original_language: 'en', genres: [{ id: 9648 }] };
const anime = { name: 'Long Road', first_air_date: '2023-09-29', number_of_seasons: 1, number_of_episodes: 28, original_language: 'ja', genres: [{ id: 16 }] };

test('titleStageBKind reads anime from a details payload', () => {
  assert.equal(titleStageBKind(movie, 'movie'), 'movie');
  assert.equal(titleStageBKind(show, 'tv'), 'tv');
  assert.equal(titleStageBKind(anime, 'tv'), 'anime');
  assert.equal(titleStageBKind({ ...anime, original_language: 'en' }, 'tv'), 'tv');
  assert.equal(titleStageBKind(null, 'movie'), 'movie');
});

test('titleFacts: year, then length for the kind, then certification', () => {
  assert.deepEqual(titleFacts(movie, 'movie', { certification: 'PG-13' }), [
    { kind: 'year', value: '2024' }, { kind: 'runtime', value: '2h 46m' }, { kind: 'certification', value: 'PG-13' },
  ]);
  assert.deepEqual(titleFacts(show, 'tv', { certification: 'TV-MA' }), [
    { kind: 'year', value: '2022' }, { kind: 'seasons', value: 2 }, { kind: 'certification', value: 'TV-MA' },
  ]);
  // An anime series counts episodes, as the frame does.
  assert.deepEqual(titleFacts(anime, 'tv'), [{ kind: 'year', value: '2023' }, { kind: 'episodes', value: 28 }]);
  // Without an episode count it falls back to seasons; nothing known says nothing.
  assert.deepEqual(titleFacts({ ...anime, number_of_episodes: 0 }, 'tv'), [{ kind: 'year', value: '2023' }, { kind: 'seasons', value: 1 }]);
  assert.deepEqual(titleFacts({}, 'movie'), []);
  assert.deepEqual(titleFacts(null, 'tv'), []);
});

test('titleDateLabel keeps the day as written', () => {
  assert.equal(titleDateLabel('2024-03-01'), 'Mar 1, 2024');
  assert.equal(titleDateLabel('2025-01-31T00:00:00Z'), 'Jan 31, 2025');
  assert.equal(titleDateLabel(''), '');
  assert.equal(titleDateLabel(null), '');
});

test('titleDetailRows is the movie table, and nothing for a show', () => {
  assert.deepEqual(titleDetailRows(movie, 'movie'), [
    { key: 'director', value: 'A. Director' },
    { key: 'runtime', value: '2h 46m' },
    { key: 'released', value: 'Mar 1, 2024' },
  ]);
  assert.deepEqual(titleDetailRows({ title: 'Bare' }, 'movie'), []);
  assert.deepEqual(titleDetailRows(show, 'tv'), []);
  assert.deepEqual(titleDetailRows(null, 'movie'), []);
});

test('titleDetailRows gives each director with a TMDB id, so they can be followed', () => {
  const withIds = { ...movie, credits: { crew: [{ id: 11, job: 'Director', name: 'A. Director', profile_path: '/a.jpg' }, { id: 12, job: 'Writer', name: 'A. Writer' }, { id: 13, job: 'Director', name: 'B. Director' }] } };
  assert.deepEqual(titleDetailRows(withIds, 'movie')[0], {
    key: 'director', value: 'A. Director, B. Director',
    people: [
      { id: 11, name: 'A. Director', profile_path: '/a.jpg', known_for_department: 'Directing' },
      { id: 13, name: 'B. Director', profile_path: null, known_for_department: 'Directing' },
    ],
  });
});

test('titleStatus shows the furthest the viewer has got', () => {
  assert.equal(titleStatus(), 'none');
  assert.equal(titleStatus({ inList: true }), 'want');
  assert.equal(titleStatus({ inList: true, isWatching: true }), 'watching');
  assert.equal(titleStatus({ isWatching: true, watched: true }), 'watched');
  assert.equal(titleStatus({ watched: true, dnf: true }), 'dnf');
});

test('titleStatusChoices: every other status is one tap away', () => {
  // Nothing chosen: Want to watch has its own button, so the menu leaves it out.
  assert.deepEqual(titleStatusChoices({ status: 'none', isMovie: true }), ['watched', 'dnf']);
  assert.deepEqual(titleStatusChoices({ status: 'want', isMovie: false }), ['watching', 'watched', 'dnf']);
  // A status that is set can be changed to any other, or cleared.
  assert.deepEqual(titleStatusChoices({ status: 'watched', isMovie: true }), ['want', 'dnf', 'clear']);
  assert.deepEqual(titleStatusChoices({ status: 'dnf', isMovie: false }), ['want', 'watching', 'watched', 'clear']);
  assert.deepEqual(titleStatusChoices({ status: 'watching', isMovie: false }), ['want', 'watched', 'dnf', 'clear']);
});

test('titleStatusChoices: read-only only takes away', () => {
  assert.deepEqual(titleStatusChoices({ status: 'none', readOnly: true }), []);
  assert.deepEqual(titleStatusChoices({ status: 'want', readOnly: true }), []);
  assert.deepEqual(titleStatusChoices({ status: 'watched', readOnly: true }), ['clear']);
});

test('splitTitleOffers puts each service in one group, once', () => {
  const offer = (providerId, providerName, offerType) => ({ providerId, providerName, logoPath: null, offerType, price: null });
  const offers = [
    offer(-1, 'Mine', 'Subscription'), offer(-2, 'Theirs', 'Subscription'), offer(-3, 'Freebie', 'Free with ads'),
    offer(-4, 'Store', 'Rent'), offer(-4, 'Store', 'Buy'), offer(-1, 'Mine', 'Buy'), offer(-5, 'Mine too', 'Rent'),
  ];
  const split = splitTitleOffers(offers, [{ id: -1, name: 'Mine' }, { id: '-5', name: 'Mine too' }]);
  assert.deepEqual(split.yours.map(o => o.providerName), ['Mine']);
  assert.deepEqual(split.others.map(o => o.providerName), ['Theirs', 'Freebie']);
  // A store that both rents and sells is one chip; a rental is never "on your services".
  assert.deepEqual(split.rentBuy.map(o => [o.providerName, o.offerType]), [['Store', 'Rent'], ['Mine too', 'Rent']]);
  // No services picked: nothing is "yours".
  assert.deepEqual(splitTitleOffers(offers, null).yours, []);
  assert.deepEqual(splitTitleOffers(offers, []).others.map(o => o.providerName), ['Mine', 'Theirs', 'Freebie']);
  assert.deepEqual(splitTitleOffers(null, null), { yours: [], others: [], rentBuy: [] });
});

test('splitTitleOffers shows Prime Video once, and as yours when any tier is saved', () => {
  // Ids and names from signupLinks.js (TMDB US /watch/providers, 2026-12-04).
  const offer = (providerId, providerName, offerType) => ({ providerId, providerName, logoPath: null, offerType });
  const offers = [
    offer(9, 'Amazon Prime Video', 'Subscription'), offer(2100, 'Amazon Prime Video with Ads', 'Subscription'),
    offer(613, 'Amazon Prime Video Free with Ads', 'Free with ads'), offer(10, 'Amazon Video', 'Rent'),
  ];
  const none = splitTitleOffers(offers, []);
  assert.deepEqual(none.others.map(o => [o.providerId, o.providerName]), [[9, 'Amazon Prime Video']]);
  assert.deepEqual(none.rentBuy.map(o => o.providerName), ['Amazon Video']);
  const saved = splitTitleOffers(offers, [{ id: 2100 }]);
  assert.deepEqual(saved.yours.map(o => o.providerId), [9]);
  assert.deepEqual(saved.others, []);
});

test('titleInTheaters: a new released movie with nowhere to watch at home', () => {
  const now = new Date('2024-03-20').getTime();
  assert.equal(titleInTheaters(movie, 'movie', false, now), true);
  assert.equal(titleInTheaters(movie, 'movie', true, now), false);
  assert.equal(titleInTheaters(movie, 'movie', false, new Date('2024-08-01').getTime()), false);
  assert.equal(titleInTheaters(movie, 'movie', false, new Date('2024-02-01').getTime()), false);
  assert.equal(titleInTheaters({ ...movie, status: 'Post Production' }, 'movie', false, now), false);
  assert.equal(titleInTheaters(show, 'tv', false, now), false);
});

test('titleSeasonNumbers and titleOpeningSeason', () => {
  const seasons = titleSeasonNumbers({ seasons: [{ season_number: 2 }, { season_number: 0 }, { season_number: 1 }] });
  assert.deepEqual(seasons, [1, 2]);
  assert.deepEqual(titleSeasonNumbers({ number_of_seasons: 3 }), [1, 2, 3]);
  assert.deepEqual(titleSeasonNumbers(null), []);
  assert.equal(titleOpeningSeason(seasons, null), 1);
  assert.equal(titleOpeningSeason(seasons, { current_season: 2 }), 2);
  // Caught up: the pointer waits on a season that is not out yet.
  assert.equal(titleOpeningSeason(seasons, { current_season: 3 }), 2);
  assert.equal(titleOpeningSeason([], { current_season: 1 }), null);
});

const episodes = [1, 2, 3, 4, 5, 6].map(n => ({ episode_number: n, name: `Episode name ${n}`, air_date: `2025-01-0${n}`, runtime: 40 + n }));

test('titleEpisodeRows draws the up-next episode with its neighbors', () => {
  const rows = titleEpisodeRows(episodes, { season: 2, progress: { current_season: 2, current_episode: 4 } });
  assert.deepEqual(rows.map(r => [r.number, r.state]), [[3, 'watched'], [4, 'next'], [5, 'unwatched']]);
  assert.deepEqual([rows[0].name, rows[0].date, rows[0].runtime], ['Episode name 3', 'Jan 3, 2025', 43]);
  // First and last episodes still give three rows.
  assert.deepEqual(titleEpisodeRows(episodes, { season: 2, progress: { current_season: 2, current_episode: 1 } }).map(r => r.number), [1, 2, 3]);
  assert.deepEqual(titleEpisodeRows(episodes, { season: 2, progress: { current_season: 2, current_episode: 6 } }).map(r => [r.number, r.state]), [[4, 'watched'], [5, 'watched'], [6, 'next']]);
});

test('titleEpisodeRows without an up-next episode in the season starts at the top', () => {
  assert.deepEqual(titleEpisodeRows(episodes, { season: 1, progress: { current_season: 2, current_episode: 4 } }).map(r => [r.number, r.state]), [[1, 'watched'], [2, 'watched'], [3, 'watched']]);
  assert.deepEqual(titleEpisodeRows(episodes, { season: 1 }).map(r => r.state), ['unwatched', 'unwatched', 'unwatched']);
  assert.deepEqual(titleEpisodeRows(episodes, { season: 1, allWatched: true }).map(r => r.state), ['watched', 'watched', 'watched']);
  assert.deepEqual(titleEpisodeRows(episodes.slice(0, 2), { season: 1 }).map(r => r.number), [1, 2]);
  assert.deepEqual(titleEpisodeRows(null, { season: 1 }), []);
});

test('titleEpisodeRows lets a per-episode tick override the pointer', () => {
  const rows = titleEpisodeRows(episodes, { season: 2, progress: { current_season: 2, current_episode: 2 }, episodeStates: { '2:3': true, '2:1': false } });
  assert.deepEqual(rows.map(r => [r.number, r.state]), [[1, 'unwatched'], [2, 'next'], [3, 'watched']]);
  // A missing runtime or name is left empty rather than invented.
  const [bare] = titleEpisodeRows([{ episode_number: 1 }], { season: 1 });
  assert.deepEqual(bare, { number: 1, name: '', date: '', runtime: null, state: 'unwatched' });
});

test('episodeTickPlan picks the same write as the episode guide', () => {
  const progress = { current_season: 2, current_episode: 4 };
  const base = { season: 2, episodeCount: 6, progress };
  // Tracked one by one: flip just that episode.
  assert.deepEqual(episodeTickPlan({ ...base, watched: false, episodeNumber: 5, sparse: true }), { type: 'sparse', watched: true });
  assert.deepEqual(episodeTickPlan({ ...base, watched: true, episodeNumber: 3, sparse: true }), { type: 'sparse', watched: false });
  // The up-next episode is the usual step forward.
  assert.deepEqual(episodeTickPlan({ ...base, watched: false, episodeNumber: 4 }), { type: 'advance' });
  // A later episode moves the pointer just past it.
  assert.deepEqual(episodeTickPlan({ ...base, watched: false, episodeNumber: 5 }), { type: 'pointer', season: 2, episode: 6, finishedSeason: null });
  // The season's last episode rolls into the next season.
  assert.deepEqual(episodeTickPlan({ ...base, watched: false, episodeNumber: 6 }), { type: 'pointer', season: 3, episode: 1, finishedSeason: 3 });
  // Unticking brings the pointer back to that episode.
  assert.deepEqual(episodeTickPlan({ ...base, watched: true, episodeNumber: 2 }), { type: 'pointer', season: 2, episode: 2, finishedSeason: null });
  // Not tracking this show: nothing to write.
  assert.deepEqual(episodeTickPlan({ ...base, progress: null, watched: false, episodeNumber: 1 }), { type: 'none' });
  assert.deepEqual(episodeTickPlan({ ...base, watched: false, episodeNumber: 9 }), { type: 'none' });
});

test('the trailer is an official Trailer, then a Teaser, then any YouTube clip', () => {
  // Made-up video keys in YouTube's shape (11 URL-safe characters).
  const clip = { site: 'YouTube', type: 'Clip', key: 'clip_clip-1' };
  const teaser = { site: 'YouTube', type: 'Teaser', key: 'teaser-tea1' };
  const trailer = { site: 'YouTube', type: 'Trailer', key: 'trailer_tr1' };
  const videos = (...results) => ({ videos: { results } });
  assert.equal(titleTrailerKey(videos(clip, teaser, trailer)), 'trailer_tr1');
  assert.equal(titleTrailerKey(videos(clip, teaser)), 'teaser-tea1');
  assert.equal(titleTrailerKey(videos(clip)), 'clip_clip-1');
  // Another site's video, and a key that is not a YouTube id, are passed over.
  assert.equal(titleTrailerKey(videos({ site: 'Vimeo', type: 'Trailer', key: 'trailer_tr1' })), null);
  assert.equal(titleTrailerKey(videos({ site: 'YouTube', type: 'Trailer', key: '"><script>' }, clip)), 'clip_clip-1');
  assert.equal(titleTrailerKey({}), null);
  assert.equal(titleTrailerKey(null), null);
  // Every candidate, best first, so a refused video can be followed by the next.
  assert.deepEqual(titleTrailerKeys(videos(clip, teaser, trailer, teaser)), ['trailer_tr1', 'teaser-tea1', 'clip_clip-1']);
  assert.deepEqual(titleTrailerKeys(videos(clip, teaser, trailer), 2), ['trailer_tr1', 'teaser-tea1']);
  assert.deepEqual(titleTrailerKeys(null), []);
});

test("titleWriting: a review needs watched or didn't finish, a private note works any time", () => {
  for (const status of ['none', 'want', 'watching']) {
    assert.deepEqual(titleWriting({ status, notesReady: true }), { review: false, note: true }, status);
  }
  for (const status of ['watched', 'dnf']) {
    assert.deepEqual(titleWriting({ status, notesReady: true }), { review: true, note: true }, status);
  }
  // The note button waits for the notes, so it never says "Add" over a saved note.
  assert.deepEqual(titleWriting({ status: 'watched', notesReady: false }), { review: true, note: false });
  // Read-only on the free plan: nothing to write.
  assert.deepEqual(titleWriting({ status: 'watched', readOnly: true, notesReady: true }), { review: false, note: false });
  assert.deepEqual(titleWriting({ status: 'none', readOnly: true, notesReady: true }), { review: false, note: false });
});

test('titleWritingBoxes: both boxes always answer, and an empty one says why', () => {
  // Not watched: the review waits, the note can be written.
  assert.deepEqual(titleWritingBoxes({ status: 'want', notes: 'ready' }), {
    review: { text: '', canEdit: false, empty: 'needsWatched' },
    note: { text: '', canEdit: true, empty: 'prompt' },
  });
  // Watched, both written.
  assert.deepEqual(titleWritingBoxes({ status: 'watched', notes: 'ready', review: 'Loved the score.', note: 'From a friend.' }), {
    review: { text: 'Loved the score.', canEdit: true, empty: null },
    note: { text: 'From a friend.', canEdit: true, empty: null },
  });
  // Didn't finish counts as a viewing; blank text is no text.
  assert.deepEqual(titleWritingBoxes({ status: 'dnf', notes: 'ready', review: '   ' }).review, { text: '', canEdit: true, empty: 'prompt' });
  // The notes have not arrived: never a guessed note, never an Add button.
  assert.deepEqual(titleWritingBoxes({ status: 'none', notes: 'loading', note: 'stale' }).note, { text: '', canEdit: false, empty: 'loading' });
  assert.deepEqual(titleWritingBoxes({ status: 'none', notes: 'error' }).note, { text: '', canEdit: false, empty: 'error' });
  // Read-only: saved words still show, nothing can be written.
  assert.deepEqual(titleWritingBoxes({ status: 'watched', readOnly: true, notes: 'ready', review: 'Kept.' }), {
    review: { text: 'Kept.', canEdit: false, empty: null },
    note: { text: '', canEdit: false, empty: 'none' },
  });
  assert.equal(titleWritingBoxes({ status: 'none', readOnly: true, notes: 'ready' }).review.empty, 'none');
});
