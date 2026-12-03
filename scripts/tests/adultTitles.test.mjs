import test from 'node:test';
import assert from 'node:assert/strict';
import { stripAdultFromSitemapXml } from '../../supabase/functions/_shared/titleSitemap.js';
import { adultTitleReason, ADULT_TITLE_DENYLIST, ADULT_TITLE_KEYWORDS } from '../../supabase/functions/_shared/adultTitles.js';

// ── adultTitleReason: positive matches ───────────────────────────────────

test('tmdb_adult: adult=true is flagged regardless of title', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, adult: true, title: 'Normal Title' }), 'tmdb_adult');
});

test('tmdb_adult: adult=true for TV', () => {
  assert.equal(adultTitleReason({ type: 'tv', id: 2, adult: true, title: 'Normal Show' }), 'tmdb_adult');
});

test('denylist: a denylisted movie is flagged', () => {
  // Temporarily add a test entry
  ADULT_TITLE_DENYLIST.add('movie:99999');
  try {
    assert.equal(adultTitleReason({ type: 'movie', id: 99999, title: 'Some Title' }), 'denylist');
  } finally {
    ADULT_TITLE_DENYLIST.delete('movie:99999');
  }
});

test('denylist: a denylisted TV show is flagged', () => {
  ADULT_TITLE_DENYLIST.add('tv:88888');
  try {
    assert.equal(adultTitleReason({ type: 'tv', id: 88888, title: 'Some Show' }), 'denylist');
  } finally {
    ADULT_TITLE_DENYLIST.delete('tv:88888');
  }
});

// ── title_keyword: each keyword triggers a match ─────────────────────────

for (const keyword of ADULT_TITLE_KEYWORDS) {
  test(`title_keyword: "${keyword}" in title is flagged`, () => {
    const title = `The ${keyword.charAt(0).toUpperCase() + keyword.slice(1)} Movie`;
    assert.equal(adultTitleReason({ type: 'movie', id: 1, title }), 'title_keyword');
  });
}

test('title_keyword: case-insensitive match', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: 'THE HENTAI SHOW' }), 'title_keyword');
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: 'Hentai Paradise' }), 'title_keyword');
});

test('title_keyword: multi-word keywords match', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: 'The Sex Tape Scandal' }), 'title_keyword');
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: 'An Adult Film Story' }), 'title_keyword');
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: 'The Sex Slave' }), 'title_keyword');
});

// ── Priority: tmdb_adult wins over denylist and keyword ──────────────────

test('tmdb_adult takes priority over denylist', () => {
  ADULT_TITLE_DENYLIST.add('movie:77777');
  try {
    assert.equal(adultTitleReason({ type: 'movie', id: 77777, adult: true, title: 'Porn Movie' }), 'tmdb_adult');
  } finally {
    ADULT_TITLE_DENYLIST.delete('movie:77777');
  }
});

// ── False positives: mainstream titles must NOT match ─────────────────────

const FALSE_POSITIVES = [
  'Sex Education',
  'Sex and the City',
  'The Naked Gun',
  'Naked and Afraid',
  'Dirty Dancing',
  'Dick Tracy',
  'The Dick Cavett Show',
  'Sex Drive',
  'Orgazmo',
  'The 40-Year-Old Virgin',
  'American Pie',
  'Basic Instinct',
  'Fatal Attraction',
  'Fifty Shades of Grey',
  'The Big Lebowski',
  'Kill Bill',
  'Deadpool',
  'Sausage Party',
  'Superbad',
  'Eyes Wide Shut',
  'The Wolf of Wall Street',
  'Nymphomaniac',  // "nympho" is a substring but requires word boundary
  'Sexy Beast',
];

for (const title of FALSE_POSITIVES) {
  test(`false positive: "${title}" must NOT be flagged`, () => {
    assert.equal(adultTitleReason({ type: 'movie', id: 1, adult: false, title }), null);
  });
}

// ── Clean titles: null for normal titles ─────────────────────────────────

test('a normal movie returns null', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 693134, adult: false, title: 'Dune: Part Two' }), null);
});

test('a normal TV show returns null', () => {
  assert.equal(adultTitleReason({ type: 'tv', id: 1399, adult: false, title: 'Game of Thrones' }), null);
});

test('no title and no adult flag returns null', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: undefined }), null);
});

test('empty title returns null', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, title: '' }), null);
});

// ── seeded denylist and sitemap strip ────────────────────────────────────

test('mainstream titles that contain xXx / Sex / Dick are not flagged', () => {
  for (const title of ['xXx', 'xXx: Return of Xander Cage', 'Sex Education', 'Sex and the City', 'Dick Tracy', 'Moby Dick', 'Naked Gun']) {
    assert.equal(adultTitleReason({ type: 'movie', id: 1, title }), null, title);
  }
});

test('seeded denylist flags the sweep results', () => {
  for (const key of ['tv:95897', 'tv:81044', 'movie:233651', 'movie:20850']) assert.ok(ADULT_TITLE_DENYLIST.has(key), key);
  assert.equal(adultTitleReason({ type: 'tv', id: 95897, title: 'Overflow' }), 'denylist');
});

test('stripAdultFromSitemapXml removes denylisted and keyword titles, keeps the rest', () => {
  const entry = (slug) => `<url><loc>https://theplot.tv/${slug}</loc><changefreq>weekly</changefreq></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    entry('tv/overflow-95897'), entry('movie/porno-576004'), entry('movie/dune-438631'), entry('movie/xxx-return-of-xander-cage-47971'),
  ].join('\n')}\n</urlset>`;
  const out = stripAdultFromSitemapXml(xml);
  assert.doesNotMatch(out, /overflow-95897/);
  assert.doesNotMatch(out, /porno-576004/);
  assert.match(out, /dune-438631/);
  assert.match(out, /xander-cage-47971/);
  assert.match(out, /<\/urlset>/);
});
