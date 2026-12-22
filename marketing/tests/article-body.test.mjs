import test from 'node:test';
import assert from 'node:assert/strict';
import { articleExcerpt, isArticleTable, isTrailerBlock, renderArticleBlock } from '../../supabase/functions/_shared/articleBody.js';
import { renderTheWeekBlock } from '../../supabase/functions/_shared/theWeek.js';
import { linkArticleTitles } from '../../supabase/functions/_shared/articleTitleLinks.js';

const TABLE = [
  '| Stay | Export | Switch |',
  '| :--- | :---: | ---: |',
  '| Keep the diary | Download a file | Move the account |',
].join('\n');

test('a markdown table becomes a real table', () => {
  const html = renderArticleBlock(TABLE);
  assert.match(html, /^<div class="table-scroll"><table><thead><tr>/);
  assert.match(html, /<th>Stay<\/th><th class="a-center">Export<\/th><th class="a-right">Switch<\/th>/);
  assert.match(html, /<td>Keep the diary<\/td><td class="a-center">Download a file<\/td><td class="a-right">Move the account<\/td>/);
  assert.doesNotMatch(html, /<p>/);
});

test('prose around a table stays prose, and the opening line can be the lede', () => {
  const html = renderArticleBlock(`The choice is the point.\n${TABLE}`, { lede: true });
  assert.match(html, /^<p class="lede">The choice is the point\.<\/p><div class="table-scroll">/);
});

test('a normal paragraph is escaped, including angle brackets', () => {
  const html = renderArticleBlock('Stay <script>alert(1)</script> put.', { lede: true });
  assert.equal(html, '<p class="lede">Stay &lt;script&gt;alert(1)&lt;/script&gt; put.</p>');
});

test('the first prose mention of each attached title links to its canonical page', () => {
  const refs = [
    { title: 'Dune: Part Three', href: 'https://theplot.tv/movie/dune-part-three-1170608' },
    { title: 'Crystal Lake', href: 'https://theplot.tv/tv/crystal-lake-213562' },
  ];
  const linked = new Set();
  const renderProse = (text) => linkArticleTitles(text, refs, linked);
  const intro = renderArticleBlock('Dune: Part Three meets Crystal Lake. Dune: Part Three again.', { lede: true, renderProse });
  const later = renderArticleBlock('Crystal Lake returns. <script>bad</script>', { renderProse });
  assert.match(intro, /<a href="https:\/\/theplot.tv\/movie\/dune-part-three-1170608">Dune: Part Three<\/a>/);
  assert.match(intro, /<a href="https:\/\/theplot.tv\/tv\/crystal-lake-213562">Crystal Lake<\/a>/);
  assert.equal((intro.match(/href=/g) || []).length, 2);
  assert.doesNotMatch(later, /href=/);
  assert.match(later, /&lt;script&gt;bad&lt;\/script&gt;/);
});

test('a sentence with a pipe is not a table', () => {
  const html = renderArticleBlock('Stay | export, or switch.');
  assert.equal(html, '<p>Stay | export, or switch.</p>');
  assert.equal(isArticleTable('Stay | export, or switch.'), false);
});

test('a table flattened onto one line still renders when the columns agree', () => {
  const flat = '| Stay | Export | Switch | | --- | --- | --- | | Keep the diary | Download a file | Move the account |';
  const html = renderArticleBlock(flat);
  assert.match(html, /<th>Stay<\/th>/);
  assert.match(html, /<td>Move the account<\/td>/);
  assert.equal(isArticleTable(flat), true);
});

test('an HTML table keeps colspan and emphasis, and drops event handlers', () => {
  const html = renderArticleBlock(
    '<table><tr><td colspan="2" onclick="alert(1)">Stay <strong>or</strong> go</td></tr><tr><td>Export</td><td>Switch</td></tr></table>',
  );
  assert.match(html, /<td colspan="2">Stay <strong>or<\/strong> go<\/td>/);
  assert.doesNotMatch(html, /onclick|alert/);
});

test('an HTML comment is omitted, and an unclosed comment is escaped', () => {
  const html = renderArticleBlock('<table><tr><td>Stay<!-- <script>alert(1)</script> --></td></tr></table>');
  assert.match(html, /<td>Stay<\/td>/);
  assert.equal(html.includes('<!--'), false);
  assert.equal(html.includes('<script'), false);
  assert.equal(html.includes('<SCRIPT'), false);
  assert.equal(html.includes('alert'), false);
  const open = renderArticleBlock('<table><tr><td>Stay<!-- never closed</td></tr></table>');
  assert.match(open, /^<p>&lt;table&gt;/);
  assert.doesNotMatch(open, /<table/);
});

test('a script inside a table is not emitted', () => {
  const html = renderArticleBlock('<table><tr><td><script>alert(1)</script>Stay</td></tr></table>');
  assert.match(html, /<td>Stay<\/td>/);
  assert.equal(html.includes('<script'), false);
  assert.equal(html.includes('<SCRIPT'), false);
  assert.equal(html.includes('alert'), false);
});

test('a link inside a table is text, not an anchor', () => {
  const html = renderArticleBlock('<table><tr><td><a href="javascript:alert(1)">Stay</a></td></tr></table>');
  assert.match(html, /<td>Stay<\/td>/);
  assert.doesNotMatch(html, /<a |javascript/);
});

test('an unknown tag inside a cell is not rendered as HTML', () => {
  const html = renderArticleBlock('<table><tr><td><font>Stay</font></td></tr></table>');
  assert.match(html, /^<p>&lt;table&gt;/);
  assert.doesNotMatch(html, /<table|<font/);
});

test('the card excerpt skips a leading table', () => {
  const excerpt = articleExcerpt([TABLE, 'Letterboxd is selling. Plot is the diary that still opens.']);
  assert.equal(excerpt, 'Letterboxd is selling. Plot is the diary that still opens.');
  assert.equal(articleExcerpt([TABLE, 'Letterboxd is selling.'], 10), 'Letterboxd');
});

const TRAILER_A = 'TRAILER: https://www.youtube.com/watch?v=mo7-mJ6wKho';
const TRAILER_B = 'TRAILER: https://www.youtube.com/watch?v=dtr5JL1zkiM';

test('a TRAILER line on a regular article becomes the same YouTube embed as a roundup', () => {
  const html = renderArticleBlock(TRAILER_A);
  assert.equal(html, renderTheWeekBlock(TRAILER_A));
  assert.match(html, /class="tw-video"/);
  assert.match(html, /youtube-nocookie\.com\/embed\/mo7-mJ6wKho\?rel=0/);
  assert.match(html, /title="Watch the official trailer"/);
  assert.doesNotMatch(html, /<p>/);
  assert.equal(isTrailerBlock(TRAILER_A), true);
});

test('several TRAILER lines in one guide each become a player, and prose stays prose', () => {
  const blocks = [
    'Three films worth a night in.',
    TRAILER_A,
    'The first pick is a quiet thriller.',
    TRAILER_B,
    'The second pick is louder, and funnier.',
    'Save the ones that fit the week.',
  ];
  const html = blocks.map((block, i) => renderArticleBlock(block, { lede: i === 0 })).join('');
  assert.match(html, /^<p class="lede">Three films worth a night in\.<\/p>/);
  assert.equal((html.match(/class="tw-video"/g) || []).length, 2);
  assert.match(html, /embed\/mo7-mJ6wKho/);
  assert.match(html, /embed\/dtr5JL1zkiM/);
  assert.match(html, /<p>The first pick is a quiet thriller\.<\/p>/);
  assert.match(html, /<p>The second pick is louder, and funnier\.<\/p>/);
  assert.match(html, /<p>Save the ones that fit the week\.<\/p>/);
  assert.doesNotMatch(html, /TRAILER:/);
});

test('a malformed TRAILER line stays escaped text, and the excerpt skips a real one', () => {
  const fake = renderArticleBlock('TRAILER: https://evil.example/watch?v=mo7-mJ6wKho');
  assert.equal(fake, '<p>TRAILER: https://evil.example/watch?v=mo7-mJ6wKho</p>');
  assert.doesNotMatch(fake, /iframe|tw-video/);
  const short = renderArticleBlock('TRAILER: https://www.youtube.com/watch?v=short');
  assert.match(short, /^<p>TRAILER:/);
  assert.equal(isTrailerBlock('TRAILER: https://www.youtube.com/watch?v=short'), false);
  assert.equal(
    articleExcerpt([TRAILER_A, 'Letterboxd is selling. Plot is the diary that still opens.']),
    'Letterboxd is selling. Plot is the diary that still opens.',
  );
});
