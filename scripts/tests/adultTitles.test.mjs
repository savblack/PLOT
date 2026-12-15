import test from 'node:test';
import assert from 'node:assert/strict';
import { stripAdultFromSitemapXml } from '../../supabase/functions/_shared/titleSitemap.js';
import {
  adultTitleReason,
  tmdbKeywordNames,
  ADULT_KEYWORDS,
  ADULT_TITLE_ALLOW,
  ADULT_TITLE_DENYLIST,
  ADULT_TITLE_REVIEW,
} from '../../supabase/functions/_shared/adultTitles.js';

const withTemp = (set, key, fn) => {
  set.add(key);
  try { fn(); } finally { set.delete(key); }
};

// ── Data-driven rule ─────────────────────────────────────────────────────

test('tmdb_adult: adult=true is flagged for movies and TV', () => {
  assert.equal(adultTitleReason({ type: 'movie', id: 1, adult: true }), 'tmdb_adult');
  assert.equal(adultTitleReason({ type: 'tv', id: 2, adult: true }), 'tmdb_adult');
});

for (const keyword of ADULT_KEYWORDS) {
  test(`tmdb_keyword: "${keyword}" flags a title that is not on any list`, () => {
    assert.equal(adultTitleReason({ type: 'movie', id: 424242, keywords: ['drama', keyword] }), 'tmdb_keyword');
  });
}

test('tmdbKeywordNames reads movie (keywords.keywords) and tv (keywords.results) shapes, lower-cased', () => {
  assert.deepEqual(tmdbKeywordNames({ keywords: { keywords: [{ name: 'Hentai' }] } }), ['hentai']);
  assert.deepEqual(tmdbKeywordNames({ keywords: { results: [{ name: 'ecchi' }] } }), ['ecchi']);
  assert.deepEqual(tmdbKeywordNames({}), []);
});

test('broad TMDB keywords do not flag on their own (erotic thriller, pornography, prostitute, bdsm, nudity)', () => {
  const keywords = ['erotic thriller', 'pornography', 'porn industry', 'prostitute', 'bdsm', 'nudity', 'erotic movie', 'unsimulated sex', 'sexploitation'];
  assert.equal(adultTitleReason({ type: 'movie', id: 424243, keywords }), null);
});

test('title words are never used: no title argument exists and mainstream ids stay clean', () => {
  // Zack and Miri Make a Porno, Naked, An Affair to Die For, Naked and Afraid, Teenage Sex and Death at Camp Miasma
  for (const [type, id] of [['movie', 10358], ['movie', 21450], ['movie', 574883], ['tv', 58832], ['movie', 1240889]]) {
    assert.equal(adultTitleReason({ type, id, adult: false, keywords: [] }), null, `${type}:${id}`);
  }
});

// ── Override lists ───────────────────────────────────────────────────────

test('deny list hides a title with no keywords', () => {
  withTemp(ADULT_TITLE_DENYLIST, 'movie:99999', () => {
    assert.equal(adultTitleReason({ type: 'movie', id: 99999 }), 'denylist');
  });
});

test('review list hides a title and is reported as review', () => {
  withTemp(ADULT_TITLE_DENYLIST, 'tv:88888', () => {
    withTemp(ADULT_TITLE_REVIEW, 'tv:88888', () => {
      assert.equal(adultTitleReason({ type: 'tv', id: 88888 }), 'review');
    });
  });
});

test('allow list keeps a mainstream title indexable even with an explicit keyword', () => {
  withTemp(ADULT_TITLE_ALLOW, 'movie:424244', () => {
    assert.equal(adultTitleReason({ type: 'movie', id: 424244, keywords: ['softcore'] }), null);
  });
});

test('allow list beats the deny list (Savannah hand-check decisions stick)', () => {
  withTemp(ADULT_TITLE_DENYLIST, 'movie:424245', () => {
    withTemp(ADULT_TITLE_ALLOW, 'movie:424245', () => {
      assert.equal(adultTitleReason({ type: 'movie', id: 424245 }), null);
    });
  });
});

test('TMDB adult=true beats the allow list', () => {
  withTemp(ADULT_TITLE_ALLOW, 'movie:424246', () => {
    assert.equal(adultTitleReason({ type: 'movie', id: 424246, adult: true }), 'tmdb_adult');
  });
});

test('the lists never overlap (a key is allow OR deny/review)', () => {
  for (const key of ADULT_TITLE_ALLOW) assert.ok(!ADULT_TITLE_DENYLIST.has(key), `${key} is in both allow and deny/review`);
});

test('every list key is movie:<id> or tv:<id>', () => {
  for (const key of [...ADULT_TITLE_ALLOW, ...ADULT_TITLE_DENYLIST]) assert.match(key, /^(movie|tv):[1-9]\d*$/, key);
});

// ── Savannah's 4 Dec 2026 hand-check ─────────────────────────────────────

const SAV_HIDE = [
  'tv:118588', 'movie:48624', 'movie:55892', 'movie:64847', 'tv:113360', 'tv:88090', 'tv:90388', 'tv:236338',
  'movie:55580', 'movie:24402', 'movie:9453', 'movie:13019', 'movie:976912', 'movie:175168', 'movie:264980',
  'movie:288987', 'movie:414770', 'movie:441168', 'movie:427719', 'movie:318256', 'tv:100444', 'movie:178862',
  'movie:15276', 'movie:77805',
];

test('all 24 titles Savannah confirmed as porn are hidden', () => {
  for (const key of SAV_HIDE) {
    const [type, id] = key.split(':');
    assert.notEqual(adultTitleReason({ type, id: Number(id) }), null, key);
  }
});

test('Overflow (tmdb adult=true, tv 95897) is hidden', () => {
  assert.equal(adultTitleReason({ type: 'tv', id: 95897, adult: true }), 'tmdb_adult');
  assert.equal(adultTitleReason({ type: 'tv', id: 95897 }), 'denylist');
});

const MAINSTREAM = [
  'movie:1240889', 'movie:10358', 'movie:21450', 'movie:574883', 'tv:58832', // named by Savannah
  'movie:115189', 'movie:37136', 'movie:36593', 'movie:8592', 'tv:9890', 'tv:81356', 'tv:96815',
  'movie:576004', 'movie:619139', 'movie:69778', 'movie:13523', 'movie:803104',
];

test('the mainstream titles Savannah named (and similar) are not on any hide list', () => {
  for (const key of MAINSTREAM) {
    const [type, id] = key.split(':');
    assert.equal(adultTitleReason({ type, id: Number(id), keywords: [] }), null, key);
  }
});

test('Zack and Miri Make a Porno and Louis Theroux: Twilight of the Porn Stars are explicitly allowed', () => {
  for (const key of ['movie:10358', 'movie:115189']) {
    assert.ok(ADULT_TITLE_ALLOW.has(key), key);
    assert.equal(adultTitleReason({ type: 'movie', id: Number(key.split(':')[1]), keywords: ['softcore'] }), null, key);
  }
});

// ── Sitemap strip ────────────────────────────────────────────────────────

test('stripAdultFromSitemapXml removes deny/review ids, keeps everything else', () => {
  const entry = (slug) => `<url><loc>https://theplot.tv/${slug}</loc><changefreq>weekly</changefreq></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    entry('tv/overflow-95897'), entry('movie/sex-and-fury-20567'), entry('movie/dune-438631'),
    entry('movie/zack-and-miri-make-a-porno-10358'), entry('tv/naked-and-afraid-58832'),
  ].join('\n')}\n</urlset>`;
  const out = stripAdultFromSitemapXml(xml);
  assert.doesNotMatch(out, /overflow-95897/);
  assert.doesNotMatch(out, /sex-and-fury-20567/);
  assert.match(out, /dune-438631/);
  assert.match(out, /zack-and-miri-make-a-porno-10358/);
  assert.match(out, /naked-and-afraid-58832/);
  assert.match(out, /<\/urlset>/);
});
