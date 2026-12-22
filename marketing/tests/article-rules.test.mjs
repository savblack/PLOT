import test from 'node:test';
import assert from 'node:assert/strict';
import { articleErrors, socialErrors } from '../../supabase/functions/_shared/articleRules.js';
import { formatWeekRange } from '../lib/dates.mjs';
import { validateCopy, validateConversation, validateGuide } from '../copy/schema.mjs';

const body = (...paras) => ({ page_title: 'A headline', page_body: paras });

test('a clean article passes', () => {
  assert.deepEqual(articleErrors(body(
    'Warrior opened fifteen years ago this week with two brothers on the same fight card.',
    'Tom Hardy plays the younger brother as a co-writer might: all subtext, few words.',
    'It holds an 8.1 on IMDb, unusual for a film that grossed less than its budget.',
    'Watch it for the final act, which trusts the fights to carry the family story.',
  )), []);
});

test('rejects em and en dashes but not hyphens', () => {
  assert.equal(articleErrors(body('A low-budget, self-improvement story by the co-writer of Young-White.')).length, 0);
  assert.match(articleErrors(body('That character—though the film hedges.'))[0], /em or en dash/);
  assert.match(articleErrors(body('Pages 12–14 of the script.'))[0], /em or en dash/);
  assert.match(articleErrors({ page_title: 'Hope — a return', page_body: ['Fine.'] })[0], /^page_title/);
});

test('rejects a quoted passage, and names a quoted title as a style slip', () => {
  assert.equal(articleErrors(body('Her previous film, "Set It Up", was a hit.')).length, 0);
  const e = articleErrors(body('One critic called it "a close remake of a film so many people already love that it has little reason to exist."'));
  assert.equal(e.length, 1);
  assert.match(e[0], /quotes a passage/);

  // A long title in quotes is a style slip, not a smuggled review quote.
  const t = articleErrors(body('"Blades of the Guardians: Wind Rises in the Desert" opens in April.'));
  assert.equal(t.length, 1);
  assert.match(t[0], /puts a title in quotation marks/);
});

test('rejects narrated research and reception', () => {
  for (const s of [
    'According to Variety, the film shot in Malta.',
    'Hardy reportedly put on 28 pounds.',
    'What critics kept coming back to was the setting.',
    'Reviews landed mixed, with several comparing it to Speed.',
    'Critics have been much harder on the film itself.',
    'Critics at the time noted how much got lost in the move.',
    'Early buzz has framed the film as a sure thing.',
  ]) {
    const e = articleErrors(body(s));
    assert.equal(e.length, 1, s);
    assert.match(e[0], /narrates research or reception/);
  }
});

test('rejects trivia framing and banned closers', () => {
  assert.match(articleErrors(body('An interesting detail: the lead is married to the star.'))[0], /banned filler/);
  assert.match(articleErrors(body('There is something here whichever mood wins out.'))[0], /banned filler/);
});

test('caps ratings and refuses a ratings closer', () => {
  const stacked = articleErrors(body(
    'Premise.',
    'It holds an 84% on Rotten Tomatoes, a 71 on Metacritic and an 8.1 on IMDb.',
    'Close on the point.',
  ));
  assert.equal(stacked.length, 1);
  assert.match(stacked[0], /cites a rating 3 times/);

  const closer = articleErrors(body('Premise.', 'Point.', 'It sits at 85% on Rotten Tomatoes, numbers that back up its reputation.'));
  assert.equal(closer.length, 1);
  assert.match(closer[0], /closes on a ratings sentence/);

  // The check reads the closing SENTENCE, not the whole closing paragraph, so a
  // score cited on the way to a final critical sentence is fine.
  assert.deepEqual(articleErrors(body(
    'Premise.',
    'Point.',
    'Its 35% on Rotten Tomatoes says how divided reviewers were. The chemistry, not that verdict, is why people still return to it.',
  )), []);
});

test('rejects research seams the reader should never see', () => {
  for (const t of [
    'Plot could not verify a second season order.',
    'We were unable to confirm the release date.',
    'Nothing in our records ties the two together.',
  ]) {
    const e = articleErrors(body(t));
    assert.equal(e.length, 1, t);
    assert.match(e[0], /research seams/);
  }
});

test('rejects an audience score, which is not in the brief', () => {
  assert.match(articleErrors(body('It holds a 97% audience score.'))[0], /audience score/);
  assert.deepEqual(articleErrors(body('It holds a 97% on Rotten Tomatoes.')), []);
});

test('rejects UK spelling in a US-default article', () => {
  assert.match(articleErrors(body('It arrives in theatres on Friday.'))[0], /British spelling/);
  assert.match(articleErrors(body('The colour palette is muted.'))[0], /British spelling/);
  assert.match(articleErrors(body('She organised the shoot around one location.'))[0], /British spelling/);
  assert.match(articleErrors(body('The late show is the better programme.'))[0], /British spelling/);
  assert.match(articleErrors(body('It opened in the city centre.'))[0], /British spelling/);
  assert.match(articleErrors(body('A favourite of the crew.'))[0], /British spelling/);
  assert.match(articleErrors(body('It is on Stan from today.'))[0], /Australian service/);
  assert.deepEqual(articleErrors(body('It arrives in theaters on Friday, in color.')), []);
  // Same-spelling words, and "cinemas" as the ordinary word for the place.
  assert.deepEqual(articleErrors(body('It arrives in cinemas on Friday.')), []);
  assert.deepEqual(articleErrors(body('The premise is a surprise, and the analysis is precise. She will practice the scene. Emphasis matters. A franchise exercise, and a promise.')), []);
  // Legal pages keep their existing wording, including British spelling.
  assert.deepEqual(articleErrors(body('It arrives in theatres on Friday.'), { legal: true }), []);
  assert.deepEqual(articleErrors(body('It arrives in theatres on Friday.'), { source: 'apps/website/terms.html' }), []);
  assert.deepEqual(articleErrors(body('It arrives in theatres on Friday.'), { source: 'apps/web/src/pages/PrivacyPage.jsx' }), []);
});

test('rejects a Title Case post-type label on the front of a headline', () => {
  const e = articleErrors({ page_title: 'On This Day: Die Hard turns 38', page_body: ['One.', 'Two.', 'Three.'] });
  assert.equal(e.length, 1);
  assert.match(e[0], /post type in Title Case/);
  assert.deepEqual(articleErrors({ page_title: 'Die Hard turns 38', page_body: ['One.', 'Two.', 'Three.'] }), []);
});

test('guides skip the single-title ratings rules but keep the prose rules', () => {
  const paras = ['Intro.', 'Title one holds 90% on Rotten Tomatoes.', 'Title two holds 80% on Rotten Tomatoes.', 'Title three has an 8 on IMDb.', 'Close.'];
  assert.deepEqual(articleErrors({ page_title: 'Guide', page_body: paras }, { guide: true }), []);
  assert.equal(articleErrors({ page_title: 'Guide', page_body: ['Intro—with a dash.', ...paras.slice(1)] }, { guide: true }).length, 1);
  const g = validateGuide({ page_title: 'Guide', page_body: ['Intro.', 'According to Variety, one.', 'Two.', 'Three.', 'Close.'] }, 3);
  assert.equal(g.valid, false);
});

test('TRAILER lines pass on guides, roundup-style bodies, and prose-only articles', () => {
  const trailer = 'TRAILER: https://www.youtube.com/watch?v=mo7-mJ6wKho';
  const second = 'TRAILER: https://www.youtube.com/watch?v=dtr5JL1zkiM';
  const guideParas = ['Intro.', trailer, 'One.', second, 'Two.', 'Three.', 'Close.'];
  assert.deepEqual(articleErrors({ page_title: 'Guide', page_body: guideParas }, { guide: true }), []);
  const g = validateGuide({ page_title: 'Guide', page_body: guideParas }, 3);
  assert.equal(g.valid, true, g.errors.join('; '));
  assert.equal(g.copy.inline_titles, true);
  assert.deepEqual(g.copy.page_body, guideParas);

  const proseOnly = validateGuide({
    page_title: 'Guide',
    page_body: ['Intro.', 'One.', 'Two.', 'Three.', 'Close.'],
  }, 3);
  assert.equal(proseOnly.valid, true, proseOnly.errors.join('; '));

  assert.deepEqual(articleErrors(body(
    'Warrior opened fifteen years ago this week.',
    trailer,
    'Watch it for the final act.',
  )), []);

  const otherUrl = validateGuide({
    page_title: 'Guide',
    page_body: ['Intro.', 'See https://example.com for more.', 'Two.', 'Three.', 'Close.'],
  }, 3);
  assert.equal(otherUrl.valid, false);
  assert.ok(otherUrl.errors.some((e) => /contains a URL/.test(e)));

  const fakeTrailer = validateGuide({
    page_title: 'Guide',
    page_body: ['Intro.', 'TRAILER: https://evil.example/watch?v=mo7-mJ6wKho', 'Two.', 'Three.', 'Close.'],
  }, 3);
  assert.equal(fakeTrailer.valid, false);
  assert.ok(fakeTrailer.errors.some((e) => /contains a URL/.test(e)));
});

test('validateCopy carries the article rules', () => {
  const copy = {
    x: 'Something happens.', instagram: 'A caption.', threads: 'A thought.',
    hashtags: ['a24', 'folkhorror', 'mikeflanagan'], alt_text: 'A poster.', cta_variant: 'none',
    page_title: 'A headline',
    page_body: ['One.', 'Two.', 'Critics have praised it, and it holds 90% on Rotten Tomatoes.'],
  };
  const r = validateCopy(copy);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => /narrates/.test(e)));
  assert.ok(r.errors.some((e) => /closes on a ratings sentence/.test(e)));
});

test('a watchable post must say where to watch', () => {
  const base = {
    x: 'Something happens.', instagram: 'A caption.', threads: 'A thought.',
    hashtags: ['a24', 'folkhorror', 'mikeflanagan'], alt_text: 'A poster.', cta_variant: 'none',
    page_title: 'A headline',
  };
  const noPlatform = { ...base, page_body: ['It has made the move to home viewing.', 'Two.', 'Three.'] };
  const withService = { ...base, page_body: ['It is now streaming on Netflix.', 'Two.', 'Three.'] };
  const withStore = { ...base, page_body: ['It is available to rent or buy from today.', 'Two.', 'Three.'] };
  const spelledOut = { ...base, page_body: ['It is on Disney Plus from today.', 'Two.', 'Three.'] };
  const fubo = { ...base, page_body: ['You can watch it on fuboTV.', 'Two.', 'Three.'] };
  const mgm = { ...base, page_body: ['It is streaming now on the MGM+ Amazon Channel.', 'Two.', 'Three.'] };

  const err = (copy, post_type) => validateCopy(copy, { post_type }).errors.filter(e => /where to watch/.test(e));
  assert.equal(err(noPlatform, 'now_streaming').length, 1);
  assert.equal(err(noPlatform, 'watch_tonight').length, 1);
  assert.equal(err(noPlatform, 'hidden_gem').length, 1);
  // Other post types are about something else, and a caller that does not say
  // which type it is keeps working unchanged.
  assert.deepEqual(err(noPlatform, 'on_this_day'), []);
  assert.deepEqual(err(noPlatform, undefined), []);
  for (const c of [withService, withStore, spelledOut, fubo, mgm]) assert.deepEqual(err(c, 'hidden_gem'), []);
});

test('a question has to end on a question mark and cannot cite audiences', () => {
  const bad = validateConversation({ question: 'Critics and audiences are nowhere near agreement on Matchbox.' });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => /question mark/.test(e)));
  assert.ok(bad.errors.some((e) => /audiences/.test(e)));

  const closer = validateConversation({ question: 'Did the chase earn it? No wrong answers.' });
  assert.equal(closer.valid, false);
  assert.ok(closer.errors.some((e) => /No wrong answers/.test(e)));

  const ok = validateConversation({ question: 'Did the chase earn it?' });
  assert.equal(ok.valid, true);
});

test('a rental is never called a store, but a real shop is left alone', () => {
  for (const t of [
    'It reaches digital stores on Tuesday.',
    'Rent it through major digital storefronts.',
    'It is in stores from Friday.',
  ]) {
    const e = articleErrors(body(t));
    assert.equal(e.length, 1, t);
    assert.match(e[0], /calls a rental a store/);
  }
  // A shop inside the film is not the jargon.
  assert.deepEqual(articleErrors(body('Its Texas is full of boarded up storefronts.')), []);
  assert.deepEqual(articleErrors(body('She meets her on smoke breaks behind the store.')), []);
  // And the phrasing Plot should use instead.
  assert.deepEqual(articleErrors(body('It arrives on digital, to rent or buy on Prime Video and Apple TV.')), []);
  assert.match(socialErrors({ x: 'Out now on digital stores.' })[0], /calls a rental a store/);
});

test('the social captions carry the same house rules', () => {
  assert.match(socialErrors({ x: 'It lands 1 \u2013 7 June.' })[0], /em or en dash/);
  assert.match(socialErrors({ threads: 'It arrives in theatres Friday.' })[0], /British spelling/);
  assert.match(socialErrors({ alt_text: 'A theatre marquee at night.' })[0], /British spelling/);
  assert.deepEqual(socialErrors({ alt_text: 'A theatre marquee at night.' }, { legal: true }), []);
  assert.match(socialErrors({ instagram: 'Reportedly the best of the year.' })[0], /narrates research/);
  assert.deepEqual(socialErrors({ x: 'It lands 1 to 7 June.', threads: 'In theaters Friday.' }), []);
});

test('a rental is never called streaming in a caption', () => {
  const copy = { x: 'Michael is now streaming.', threads: 'It just hit streaming.' };
  assert.equal(socialErrors(copy, { home_kind: 'rental' }).length, 2);
  assert.deepEqual(socialErrors(copy, { home_kind: 'streaming' }), []);
  assert.deepEqual(socialErrors(copy), []);
  assert.deepEqual(socialErrors({ x: 'Michael is out to rent or buy.' }, { home_kind: 'rental' }), []);
});

test('formatWeekRange never emits a dash', () => {
  assert.equal(formatWeekRange('2026-06-15', '2026-06-21'), 'June 15 to 21');
  assert.equal(formatWeekRange('2026-06-28', '2026-07-04'), 'June 28 to July 4');
  assert.deepEqual(socialErrors({ x: `All landing ${formatWeekRange('2026-06-01', '2026-06-07')}.` }), []);
});

test('rejects the monthly "New on [service] in [month]:" headline formula', () => {
  const t = (page_title) => articleErrors({ page_title, page_body: ['Fine.'] }).filter((e) => /roundup formula|and More/.test(e));
  assert.equal(t('New on Prime Video in November 2026: The Rings of Power Season 3, Blade Runner 2099, and More').length, 1);
  assert.equal(t('New on HBO Max in November: The Gilded Age and Tony').length, 1);
  assert.equal(t('Blade Runner 2099 and Rings of Power, and More').length, 1);
  assert.equal(t("The Rings of Power returns to lead Prime Video's November").length, 0);
  assert.equal(t('New on the chart this week').length, 0);
});
