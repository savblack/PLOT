import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_VOTES_CATEGORY, MIN_VOTES_QUOTED, NEWS_SOURCES,
  NEWS_HEADLINE_MAX, NEWS_URL_MAX,
  decodeEntities, headlineCandidates, isSourceUrl, parseFeed, plainText, preferCurrentMatch, selectNewsMatch, skipReason, storedHeadline,
} from '../../../../supabase/functions/_shared/newsFeed.js';

// News on Home. The bar is that a headline shown with the wrong title's artwork
// is worse than a headline not shown, so most of these pin down what is left out.
//
// Ids are small made-up numbers on purpose: they are not TMDB ids (AGENTS.md:
// never guess one) and the rules only compare and return them. Titles and
// publications in the feeds below are invented too.

const NOW = new Date('2026-12-28T12:00:00.000Z');
const SOURCE = { id: 'example', name: 'Example Trade', feed: 'https://example.com/feed/', hosts: ['example.com'] };
const NEWS_ONLY = { ...SOURCE, newsOnly: true };

const FEED = `<?xml version="1.0"?><rss><channel><title>Example Trade</title>
<item>
  <title>How One Actor Reacted to &#8216;The Lantern Road&#8217; Recast</title>
  <link>https://example.com/tv/lantern-road-recast-1/</link>
  <pubDate>Mon, 28 Dec 2026 03:55:38 +0000</pubDate>
  <category><![CDATA[TV News]]></category>
  <category><![CDATA[The Lantern Road]]></category>
  <description><![CDATA[A paragraph the publication wrote, which Plot must never keep.]]></description>
  <content:encoded><![CDATA[<p>The whole article.</p>]]></content:encoded>
</item>
<item><title><![CDATA[Tom &amp; Ann Return in <i>Harbor</i>]]></title><link>https://example.com/harbor/</link><pubDate>not a date</pubDate></item>
<item><title></title><link>https://example.com/no-headline/</link></item>
</channel></rss>`;

test('a feed gives the headline, link, date and labels, and nothing the publication wrote beyond them', () => {
  const items = parseFeed(FEED);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    headline: 'How One Actor Reacted to \u2018The Lantern Road\u2019 Recast',
    url: 'https://example.com/tv/lantern-road-recast-1/',
    publishedAt: '2026-12-28T03:55:38.000Z',
    categories: ['TV News', 'The Lantern Road'],
  });
  assert.ok(!JSON.stringify(items).includes('must never keep'));
  assert.ok(!JSON.stringify(items).includes('whole article'));
});

test('markup and entities in a headline become plain text, and a bad date is no date', () => {
  const item = parseFeed(FEED)[1];
  assert.equal(item.headline, 'Tom & Ann Return in Harbor');
  assert.equal(item.publishedAt, null);
  assert.equal(plainText('Featuring &lt;i&gt;Harbor,&lt;/i&gt; &amp;amp; more'), 'Featuring Harbor, & more');
  assert.equal(decodeEntities('&#8217;&#x2019;&rsquo;&unknown;'), '\u2019\u2019\u2019&unknown;');
});

test('something that is not a feed gives no stories', () => {
  assert.deepEqual(parseFeed('<html><body>Please subscribe</body></html>'), []);
  assert.deepEqual(parseFeed(null), []);
});

test('only an https link on the publication\u2019s own site is kept', () => {
  assert.equal(isSourceUrl(SOURCE, 'https://example.com/a/'), true);
  assert.equal(isSourceUrl(SOURCE, 'https://www.example.com/a/'), true);
  assert.equal(isSourceUrl(SOURCE, 'http://example.com/a/'), false);
  assert.equal(isSourceUrl(SOURCE, 'https://example.com.evil.test/a/'), false);
  assert.equal(isSourceUrl(SOURCE, 'https://notexample.com/a/'), false);
  assert.equal(isSourceUrl(SOURCE, 'https://user:pw@example.com/a/'), false);
  assert.equal(isSourceUrl(SOURCE, 'javascript:alert(1)'), false);
  assert.equal(isSourceUrl(SOURCE, ''), false);
});

test('a link the table would refuse is not kept, even though a URL parser accepts it', () => {
  // news_posts.url must match ^https:// and be at most 2000 characters. One
  // refused row fails a whole write, so these never reach it.
  for (const url of ['HTTPS://example.com/a/', 'https:/example.com/a/', 'https:example.com/a/', ' https://example.com/a/']) {
    assert.equal(isSourceUrl(SOURCE, url), false, url);
  }
  assert.equal(isSourceUrl(SOURCE, `https://example.com/${'a'.repeat(NEWS_URL_MAX)}`), false);
  assert.equal(isSourceUrl(SOURCE, null), false);
});

test('a stored headline fits the table and never ends on half a character', () => {
  const long = `${'a'.repeat(NEWS_HEADLINE_MAX - 1)}\u{1F3AC}\u{1F3AC}`;
  const kept = storedHeadline(long);
  assert.equal([...kept].length, NEWS_HEADLINE_MAX);
  assert.equal(kept.isWellFormed(), true);
  assert.equal(kept.endsWith('\u{1F3AC}'), true);
  assert.equal(storedHeadline('  Short  '), 'Short');
  // Half a surrogate pair written as an entity is dropped, not decoded.
  assert.equal(decodeEntities('a&#xD800;b&#55357;c'), 'abc');
});

test('every listed publication has an https feed on its own site and a unique id', () => {
  assert.equal(new Set(NEWS_SOURCES.map(s => s.id)).size, NEWS_SOURCES.length);
  for (const source of NEWS_SOURCES) assert.equal(isSourceUrl(source, source.feed), true, source.id);
});

const item = (over = {}) => ({ headline: 'H', url: 'https://example.com/a/', publishedAt: '2026-12-28T03:00:00.000Z', categories: [], ...over });

test('a death notice is left out, whatever titles it quotes', () => {
  assert.equal(skipReason(item({ headline: 'A Performer Dies: \u2018Harbor\u2019 Star Was 50' }), SOURCE, NOW), 'off_topic');
  assert.equal(skipReason(item({ headline: '\u2018Harbor\u2019 Actor Dead at 71' }), SOURCE, NOW), 'off_topic');
  assert.equal(skipReason(item({ headline: 'Why Nobody Dies in \u2018Harbor\u2019' }), SOURCE, NOW), 'off_topic');
  assert.equal(skipReason(item({ headline: '\u2018Studies in Harbor\u2019 Renewed' }), SOURCE, NOW), null);
});

test('old, undated and off-topic stories are left out before any lookup', () => {
  assert.equal(skipReason(item(), SOURCE, NOW), null);
  assert.equal(skipReason(item({ publishedAt: null }), SOURCE, NOW), 'undated');
  assert.equal(skipReason(item({ publishedAt: '2026-12-24T03:00:00.000Z' }), SOURCE, NOW), 'old');
  assert.equal(skipReason(item({ publishedAt: '2027-01-05T03:00:00.000Z' }), SOURCE, NOW), 'old');
  assert.equal(skipReason(item({ categories: ['News', 'Politics'] }), SOURCE, NOW), 'off_topic');
});

test('a feed that mixes news with features only gives its news', () => {
  assert.equal(skipReason(item({ categories: ['Movie Features'] }), NEWS_ONLY, NOW), 'not_news');
  assert.equal(skipReason(item({ categories: ['Movie News'] }), NEWS_ONLY, NOW), null);
  assert.equal(skipReason(item({ categories: ['Newsreel History'] }), NEWS_ONLY, NOW), 'not_news');
});

const texts = (headline, categories = []) => headlineCandidates({ headline, categories }).map(c => `${c.quoted ? 'q' : 'c'}${c.labelled && c.quoted ? '+' : ''}:${c.text}`);

test('a title in single quotes is a candidate, in headline order', () => {
  assert.deepEqual(texts('\u2018Harbor\u2019 Host Spills Details on \u2018Unlikely\u2019 Season'), ['q:Harbor', 'q:Unlikely']);
  assert.deepEqual(texts("Why 'The Lantern Road' Ends Now"), ['q:The Lantern Road']);
});

test('a quoted name the feed also labels is marked, and a shortened one is tried as the full label first', () => {
  assert.deepEqual(texts('\u2018Harbor\u2019 Renewed', ['TV News', 'Harbor']), ['q+:Harbor']);
  assert.deepEqual(
    texts('\u2018Harbor\u2019 Rises to $1B', ['Box Office', 'Lantern Road: Harbor']),
    ['q+:Lantern Road: Harbor', 'q:Harbor'],
  );
  // Two labels containing it settle nothing: the short form stands alone.
  assert.deepEqual(
    texts('\u2018Harbor\u2019 Rises', ['Lantern Road: Harbor', 'Harbor Two']),
    ['q:Harbor'],
  );
});

test('an apostrophe inside a quoted title does not end it early', () => {
  assert.deepEqual(texts('\u2018Marlow\u2019s Kitchen\u2019 Renewed'), ['q:Marlow\u2019s Kitchen']);
  assert.deepEqual(texts('The Studio\u2019s Plan for the Actors\u2019 Deal'), []);
});

test('double quotes are speech, not a title', () => {
  assert.deepEqual(texts('President Declares \u201CPrecision Strike\u201D on Island'), []);
  assert.deepEqual(texts('Star Says "Never Again" After Finale'), []);
});

test('a feed label counts only when the headline says it word for word and it is not a section or a service', () => {
  assert.deepEqual(texts('The Lantern Road Production Timeline Explained', ['Movie News', 'The Lantern Road']), ['c:The Lantern Road']);
  // A leading article is not part of the comparison.
  assert.deepEqual(texts('Why Lantern Road Fans Are Worried', ['The Lantern Road']), ['c:The Lantern Road']);
  assert.deepEqual(texts('Lantern Roadworks Close the Set', ['Lantern Road']), []);
  assert.deepEqual(texts('Netflix Buys News Drama for TV', ['Netflix', 'News', 'TV', 'Drama']), []);
  assert.deepEqual(texts('Any headline', ['An Unmentioned Show']), []);
});

const hit = (over = {}) => ({ id: 1, media_type: 'tv', name: 'Harbor', first_air_date: '2015-03-01', vote_count: 900, popularity: 40, ...over });
// 'Harbor' in quotes and labelled by the feed, and as a label only.
const QUOTED = { text: 'Harbor', quoted: true, labelled: true };
const LABEL = { text: 'Harbor', quoted: false, labelled: true };

test('the name must be the whole title, not part of it', () => {
  assert.equal(selectNewsMatch([hit()], QUOTED, NOW)?.id, 1);
  assert.equal(selectNewsMatch([hit({ name: 'Harbor Lights' })], QUOTED, NOW), null);
  assert.equal(selectNewsMatch([hit({ name: 'The Harbor' })], QUOTED, NOW)?.id, 1);
  assert.equal(selectNewsMatch([hit({ name: 'Le Port', original_name: 'Harbor' })], QUOTED, NOW)?.id, 1);
});

test('people, adult titles and broken ids are never a match', () => {
  assert.equal(selectNewsMatch([hit({ media_type: 'person' })], QUOTED, NOW), null);
  assert.equal(selectNewsMatch([hit({ adult: true })], QUOTED, NOW), null);
  assert.equal(selectNewsMatch([hit({ id: 0 })], QUOTED, NOW), null);
  assert.equal(selectNewsMatch(null, QUOTED, NOW), null);
});

test('an obscure old title with the same name is not believed', () => {
  const old = { first_air_date: '1979-05-01', popularity: 1 };
  assert.equal(selectNewsMatch([hit({ ...old, vote_count: MIN_VOTES_QUOTED - 1 })], QUOTED, NOW), null);
  assert.equal(selectNewsMatch([hit({ ...old, vote_count: MIN_VOTES_QUOTED })], QUOTED, NOW)?.id, 1);
  // A label needs more than a quoted name does.
  assert.equal(selectNewsMatch([hit({ ...old, vote_count: MIN_VOTES_CATEGORY - 1 })], LABEL, NOW), null);
  assert.equal(selectNewsMatch([hit({ ...old, vote_count: MIN_VOTES_CATEGORY })], LABEL, NOW)?.id, 1);
});

test('a new or unreleased title is accepted with few votes when quoted or named in full', () => {
  const fresh = { vote_count: 0, first_air_date: '2026-11-01' };
  assert.equal(selectNewsMatch([hit(fresh)], QUOTED, NOW)?.id, 1);
  assert.equal(selectNewsMatch([hit({ vote_count: 0, first_air_date: '' })], QUOTED, NOW)?.id, 1);
  // One word from a label could be a place or a plain word: it has to be established.
  assert.equal(selectNewsMatch([hit(fresh)], LABEL, NOW), null);
  const twoWords = { text: 'Lantern Road', quoted: false, labelled: true };
  assert.equal(selectNewsMatch([hit({ ...fresh, name: 'Lantern Road' })], twoWords, NOW)?.id, 1);
});

test('one quoted word the feed does not label is believed only for a current title', () => {
  const bare = { text: 'Harbor', quoted: true, labelled: false };
  // An old film of that name, however well known: a scare quote or a shortened title.
  assert.equal(selectNewsMatch([hit({ first_air_date: '2008-03-01', vote_count: 5000 })], bare, NOW), null);
  assert.equal(selectNewsMatch([hit({ first_air_date: '2026-03-01', vote_count: 4 })], bare, NOW)?.id, 1);
  // More than one word is a title.
  const full = { text: 'Lantern Road', quoted: true, labelled: false };
  assert.equal(selectNewsMatch([hit({ name: 'Lantern Road', first_air_date: '1999-03-01', vote_count: 5000 })], full, NOW)?.id, 1);
});

test('a current one-word label still counts once it is established', () => {
  assert.equal(selectNewsMatch([hit({ first_air_date: '2026-03-01', vote_count: MIN_VOTES_CATEGORY })], LABEL, NOW)?.id, 1);
});

test('between two titles of the same name the current, more popular one wins', () => {
  const results = [hit({ id: 1, popularity: 5 }), hit({ id: 2, media_type: 'movie', name: undefined, title: 'Harbor', release_date: '2026-06-01', popularity: 80 })];
  assert.equal(selectNewsMatch(results, QUOTED, NOW)?.id, 2);
});

// The three below pin what the first production run (2026-12-28) got wrong.
// Ids are small made-up numbers, not TMDB ids.
test('a headline naming a season prefers the show that could be on that season', () => {
  const [candidate] = headlineCandidates({ headline: 'Everything We Know About \u2018Night Ferry\u2019 Season 3 So Far', categories: [] });
  assert.equal(candidate.season, 3);
  assert.equal(headlineCandidates({ headline: '\u2018Night Ferry\u2019 Season Two Sets a Date', categories: [] })[0].season, 2);
  assert.equal(headlineCandidates({ headline: '\u2018Night Ferry\u2019 Sets a Date', categories: [] })[0].season, null);
  const longRunning = hit({ name: 'Night Ferry', id: 1, first_air_date: '1999-10-20', vote_count: 5000, popularity: 90 });
  const newer = hit({ name: 'Night Ferry', id: 2, first_air_date: '2023-08-31', vote_count: 2000, popularity: 30 });
  assert.equal(selectNewsMatch([longRunning, newer], candidate, NOW)?.id, 2);
  // With no season named, neither is current and neither stands well clear: left out.
  assert.equal(selectNewsMatch([longRunning, newer], { ...candidate, season: null, kind: null }, NOW), null);
  // A show that could not be on that season is not believed, even alone.
  assert.equal(selectNewsMatch([longRunning], candidate, NOW), null);
});

test('several well-known titles of one name: believed only when one is current or stands well clear', () => {
  const candidate = { text: 'Night Ferry', quoted: true, labelled: false };
  const film = (id, date, popularity) => ({ id, media_type: 'movie', title: 'Night Ferry', release_date: date, vote_count: 900, popularity });
  // Two old ones, close in popularity: left out.
  assert.equal(selectNewsMatch([film(1, '1999-01-01', 40), film(2, '2012-01-01', 30)], candidate, NOW), null);
  // One stands well clear.
  assert.equal(selectNewsMatch([film(1, '1999-01-01', 40), film(2, '2012-01-01', 8)], candidate, NOW)?.id, 1);
  // The one current title among them, and the most popular.
  assert.equal(selectNewsMatch([film(1, '2026-11-01', 40), film(2, '2012-01-01', 30)], candidate, NOW)?.id, 1);
  // A current one that an old namesake outranks: left out.
  assert.equal(selectNewsMatch([film(1, '2026-11-01', 20), film(2, '2012-01-01', 30)], candidate, NOW), null);
  // Two current ones, close: left out.
  assert.equal(selectNewsMatch([film(1, '2026-11-01', 40), film(2, '2026-03-01', 30)], candidate, NOW), null);
});

test('a headline that says series or film rules out a title of the other kind', () => {
  const kindOf = (headline) => headlineCandidates({ headline, categories: [] })[0].kind;
  assert.equal(kindOf('\u2018Night Ferry\u2019 TV Series Debuts To Record Viewers'), 'tv');
  assert.equal(kindOf('\u2018Night Ferry\u2019 Is Renewed'), 'tv');
  assert.equal(kindOf('Box Office: \u2018Night Ferry\u2019 Earns $20 Million'), 'movie');
  assert.equal(kindOf('\u2018Night Ferry\u2019: Read The Screenplay'), 'movie');
  // "Filmmaker" is a person, not a film; neither word, or both, says nothing.
  assert.equal(kindOf('How \u2018Night Ferry\u2019 Filmmaker Found the Story'), null);
  assert.equal(kindOf('\u2018Night Ferry\u2019 Sets a Date'), null);
  assert.equal(kindOf('\u2018Night Ferry\u2019 Film Becomes a Series'), null);
  const film = { id: 1, media_type: 'movie', title: 'Night Ferry', release_date: '2001-11-16', vote_count: 30000, popularity: 120 };
  const show = { id: 2, media_type: 'tv', name: 'Night Ferry', first_air_date: '2026-12-25', vote_count: 300, popularity: 20 };
  const base = { text: 'Night Ferry', quoted: true, labelled: false };
  assert.equal(selectNewsMatch([film, show], { ...base, kind: 'tv' }, NOW)?.id, 2);
  assert.equal(selectNewsMatch([film], { ...base, kind: 'tv' }, NOW), null);
  assert.equal(selectNewsMatch([film, show], { ...base, kind: 'movie' }, NOW)?.id, 1);
  assert.equal(selectNewsMatch([show], { ...base, kind: 'movie' }, NOW), null);
});

test('several little-known current titles of one name settle nothing', () => {
  const candidate = { text: 'Lantern Road', quoted: true, labelled: false };
  const unknown = (id, date) => ({ id, media_type: 'movie', title: 'Lantern Road', release_date: date, vote_count: 0, popularity: 0.2 });
  assert.equal(selectNewsMatch([unknown(1, '2026-07-11')], candidate, NOW)?.id, 1);
  assert.equal(selectNewsMatch([unknown(1, '2026-07-11'), unknown(2, ''), unknown(3, '2026-09-20')], candidate, NOW), null);
  // One that stands well clear of its namesakes is believed; a small lead is not.
  const led = (id, popularity) => ({ ...unknown(id, '2026-12-25'), popularity });
  assert.equal(selectNewsMatch([led(1, 2.8), led(2, 22)], candidate, NOW)?.id, 2);
  assert.equal(selectNewsMatch([led(1, 9), led(2, 22)], candidate, NOW), null);
  assert.equal(selectNewsMatch([led(1, 0.02), led(2, 0.2)], candidate, NOW), null);
  // Old ones of the same name do not count against the one current title.
  assert.equal(selectNewsMatch([unknown(1, '2026-07-11'), unknown(2, '2019-01-01')], candidate, NOW)?.id, 1);
  // An established one is still believed among little-known namesakes.
  const known = { ...unknown(4, '2026-03-01'), vote_count: MIN_VOTES_QUOTED };
  assert.equal(selectNewsMatch([unknown(1, '2026-07-11'), unknown(2, ''), known], candidate, NOW)?.id, 4);
});

test('a shortened name found as an old title under its label yields to a current title of the name as written', () => {
  const candidates = headlineCandidates({ headline: '\u2018Lantern\u2019 Premiere Sets a Ratings Record', categories: ['Lantern and the Long Road'] });
  assert.deepEqual(candidates.map(c => [c.text, c.expanded, c.short]), [['Lantern and the Long Road', true, false], ['Lantern', false, true]]);
  const oldFilm = { id: 1, media_type: 'movie', title: 'Lantern and the Long Road', release_date: '2001-11-16', vote_count: 30000 };
  const newShow = { id: 2, media_type: 'tv', name: 'Lantern', first_air_date: '2026-12-25', vote_count: 300 };
  const newFilm = { id: 3, media_type: 'movie', title: 'Lantern and the Long Road', release_date: '2026-12-16', vote_count: 900 };
  assert.equal(preferCurrentMatch(oldFilm, newShow, NOW)?.id, 2);
  assert.equal(preferCurrentMatch(newFilm, newShow, NOW)?.id, 3);
  assert.equal(preferCurrentMatch(oldFilm, null, NOW)?.id, 1);
  assert.equal(preferCurrentMatch(oldFilm, { ...newShow, first_air_date: '1996-01-01' }, NOW)?.id, 1);
  assert.equal(preferCurrentMatch(null, newShow, NOW)?.id, 2);
  assert.equal(preferCurrentMatch(null, null, NOW), null);
});
