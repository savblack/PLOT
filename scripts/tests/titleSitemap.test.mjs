import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderTitlesSitemap } from '../../supabase/functions/_shared/titleSitemap.js';
import { ADULT_TITLE_DENYLIST } from '../../supabase/functions/_shared/adultTitles.js';

test('the Week 1 tracked titles render as nine canonical movie URLs', async () => {
  const titles = JSON.parse(await readFile(new URL('../title-sitemap-week1.json', import.meta.url), 'utf8'));
  const { xml, count } = renderTitlesSitemap(titles);
  assert.equal(count, 9);
  for (const title of titles) {
    const slug = title.title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    assert.match(xml, new RegExp(`<loc>https://theplot\\.tv/movie/${slug}-${title.tmdb_id}</loc>`));
  }
  assert.equal((xml.match(/<url>/g) || []).length, 9);
  const withFeedDuplicate = renderTitlesSitemap([...titles, { id: 1421903, media_type: 'movie', title: 'Different feed title' }]);
  assert.match(withFeedDuplicate.xml, /<loc>https:\/\/theplot.tv\/movie\/werwulf-1421903<\/loc>/);
  assert.equal(withFeedDuplicate.count, 9);
});

test('renderTitlesSitemap drops titles matching the keyword rule', () => {
  const titles = [
    { media_type: 'movie', tmdb_id: 1, title: 'Normal Movie' },
    { media_type: 'movie', tmdb_id: 2, title: 'Secret Porno Film' },
    { media_type: 'tv', tmdb_id: 3, title: 'Hentai Show' },
    { media_type: 'movie', tmdb_id: 4, title: 'Another Normal Film' },
  ];
  const { xml, count } = renderTitlesSitemap(titles);
  assert.equal(count, 2);
  assert.match(xml, /normal-movie-1/);
  assert.match(xml, /another-normal-film-4/);
  assert.doesNotMatch(xml, /secret-porno-film-2/);
  assert.doesNotMatch(xml, /hentai-show-3/);
});

test('renderTitlesSitemap drops denylisted titles from all sources', () => {
  ADULT_TITLE_DENYLIST.add('movie:55555');
  ADULT_TITLE_DENYLIST.add('tv:66666');
  try {
    const titles = [
      { media_type: 'movie', tmdb_id: 55555, title: 'Denylisted Movie' },
      { media_type: 'tv', tmdb_id: 66666, title: 'Denylisted Show' },
      { media_type: 'movie', tmdb_id: 100, title: 'Good Movie' },
    ];
    const { xml, count } = renderTitlesSitemap(titles);
    assert.equal(count, 1);
    assert.match(xml, /good-movie-100/);
    assert.doesNotMatch(xml, /55555/);
    assert.doesNotMatch(xml, /66666/);
  } finally {
    ADULT_TITLE_DENYLIST.delete('movie:55555');
    ADULT_TITLE_DENYLIST.delete('tv:66666');
  }
});

test('renderTitlesSitemap count reflects the filtered result', () => {
  const titles = [
    { media_type: 'movie', tmdb_id: 1, title: 'OK Movie' },
    { media_type: 'movie', tmdb_id: 2, title: 'Hentai Collection' },
    { media_type: 'movie', tmdb_id: 3, title: 'Fine Movie' },
    { media_type: 'movie', tmdb_id: 4, title: 'Erotica Anthology' },
  ];
  const { count } = renderTitlesSitemap(titles);
  assert.equal(count, 2);
});
