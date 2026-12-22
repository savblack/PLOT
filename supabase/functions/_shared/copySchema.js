// The copy contract — the single source of truth for what an AI worker must
// produce for each post, and the validation boundary every worker's output
// must pass before it touches the database.
//
// This is deliberately model-agnostic. Claude Code, Codex, or any other agent
// produces the same JSON shape; save.mjs validates it here identically, so a
// weaker model can never corrupt the pipeline. Swapping the worker changes who
// fills these fields, never what "valid copy" means.

import { articleErrors, socialErrors } from './articleRules.js';
import { isTrailerBlock } from './articleBody.js';

// `journal_it` ("Log it in your Plot") was retired on 2026-11-19 with the move from
// a journal to a companion positioning; older posts that carry it are read as track_it.
export const CTA_VARIANTS = ['track_it', 'whats_on_tonight', 'none'];
const RETIRED_CTA = { journal_it: 'track_it' };

// Field-by-field spec, rendered into every brief so the worker sees the exact
// contract it must satisfy. Keep this in lockstep with validateCopy below.
export const COPY_FIELDS = [
  ['x', 'string', 'X post text. <=280 characters. No URLs except the official YouTube trailer link given in the brief, which any caption that mentions a trailer must include; a bare domain counts, so never write "at theplot.tv" here (end the CTA "with Plot" instead). No hashtags.'],
  ['instagram', 'string', 'Instagram caption, 1-3 short paragraphs. Do NOT put the hashtags here — they go in the hashtags array. No URLs except the official YouTube trailer link given in the brief (required if the caption mentions a trailer); "at theplot.tv" in the CTA is fine.'],
  ['threads', 'string', 'Threads post text, one conversational thought. No URLs except the official YouTube trailer link given in the brief, which any caption that mentions a trailer must include (the system also appends the article link, so never write "theplot.tv" here). No hashtags.'],
  ['hashtags', 'string[]', '3-5 niche hashtags for Instagram only, WITHOUT the # prefix, no spaces (e.g. "A24", "mikeflanagan").'],
  ['alt_text', 'string', 'One-sentence literal description of the image for accessibility.'],
  ['cta_variant', `enum: ${CTA_VARIANTS.join(' | ')}`, 'Which approved CTA this post uses (or "none").'],
  ['page_title', 'string', 'Headline for the theplot.tv article. Plain, specific, sentence case, no clickbait, no em or en dashes (hyphens in compound words and names are fine).'],
  ['page_body', 'string[]', '3-5 short paragraphs forming a short blog post for theplot.tv/whats-on. Same voice. Draw on the research pack in this brief AND your own web research; always paraphrase in Plot\'s voice, never quote reviews or copy Wikipedia sentences, never wrap your own words in quotation marks. No spoilers, no links, no hashtags, no em or en dashes (hyphens in compounds and names stay). Ratings: at most one score, never in the closing paragraph. No "critics have…" reception narration, no "fun fact" asides.'],
  ['sources', 'array of {title, url}', 'The sources you actually used or consulted (the TMDB/Wikipedia/IMDb links in the brief, plus anything you browsed). Stored for our review only, never shown publicly. Use [] if you used none.'],
];

// Per-post-type guidance. Moved here (was inline in the old Claude client) so
// the brief generator and any future tooling share one definition.
export const POST_TYPE_BRIEFS = {
  upcoming:
    'An "Upcoming this week" roundup. Instagram and Threads get a carousel with one card per title ' +
    '(most popular first), so their captions can tease the 2-3 most exciting titles. X gets ONLY the ' +
    'top title\'s image — the X text must carry the rest: lead with the top title, then name the other ' +
    'titles compactly (e.g. "Also this week: A, B, and C"). Fit 280 characters; drop titles before truncating mid-name.',
  countdown:
    'A countdown post. The payload says how many days remain until the release. Lead with the anticipation; ' +
    'the big number is on the image. Name the release using the payload\'s `when_label` in full, US date order ' +
    '("Friday, September 25"), NEVER a relative day and never day-month order. "This Friday" on a T-14 countdown points at the wrong ' +
    'Friday, contradicts the article it links to, and is rejected by the validator. Do not describe reviews of a film that is not out. A null ratings block means there is no score to cite.',
  now_streaming: 'This title is available to watch at home starting today. The payload\'s `home_kind` says how: "streaming" means lead with the US subscription provider from `streaming.US`; "rental" means it can now be rented or bought at home after its cinema run, so say that and name the US platforms from `digital.US` ("to rent or buy on Prime Video and Apple TV"). Never name a UK or Australian service, even if those lists are filled in. Never call a rental "streaming", and never guess a platform that isn\'t in the US list. People rent on the apps they already use, so never write "stores", "digital stores" or "storefronts"; name the platforms, or just say "on digital". If the title had a cinema run (`from_label`), the hook is the home arrival, not the end of the run.',
  trending:
    'The weekly top-10 trending chart. Comment on the most interesting movement (a new entry, a big climb, a stubborn #1). ' +
    'X gets the full top-10 chart as its single image, and the X caption names number one and every other title on the chart. Do not invent why a title moved. ' +
    'Instagram and Threads get a carousel: chart 1-5, chart 6-10, then detail cards for the top 3.',
  trailer: 'A new official trailer just dropped for this title, which is still unreleased (`when_label` is the release date). React to the trailer existing; never describe scenes you haven\'t been given, and never treat footage as proof the film works. Do not call it the first trailer unless a page you loaded says no earlier official trailer exists. Do not claim who was going to direct unless a page you loaded says so. Put the payload\'s `trailer_url` (the official YouTube link) in full in x, instagram, and threads, and use `cta_variant: none`; the validator rejects a trailer post without it.',
  on_this_day: 'A release anniversary. The payload says how many years, counted from the original theatrical release (for a US film, its US opening, not the premiere). Invite reflection or a rewatch; no spoilers, and make a title-specific critical point rather than a birthday calculation. Say "today" only when the US theatrical opening is the publish day. When that opening and TMDB\'s primary date disagree, the US opening is the anniversary, and a different publish day is not a birthday.',
  watch_tonight: 'A "what to watch tonight" pick — a title streaming right now. Make a quick, genuine case for tonight, and ALWAYS name the US platform from `streaming.US`. Do not name a UK or Australian service.',
  hidden_gem: 'A "hidden gem" — an older film (1980s onwards) that is well made but outside the obvious picks, streamable now. Say who it will reward and why it has been overlooked; ALWAYS name the US platform from `streaming.US`. Do not name a UK or Australian service. No spoilers. A film that won three or more Oscars, or that a US reader already knows as a classic, is the wrong slot: do not call it a discovery. fuboTV and MGM+ are US services when they appear in `streaming.US`. Name those services. Do not add a phrase only so a checker will pass.',
};

// ── Guides: web-only long-form SEO articles (post_type 'guide') ──
// No social copy — only the article fields. The worker writes a longer
// page_body (one short paragraph per pick) and a search-shaped page_title.
export const GUIDE_FIELDS = [
  ['page_title', 'string', 'Article headline, search-shaped and plain (e.g. "The best sci-fi on Max right now" or "If you loved Severance, watch these next"). Sentence case, no clickbait, no em or en dashes.'],
  ['page_body', 'string[]', 'EXACTLY one intro paragraph, then exactly ONE paragraph per title listed in the brief (same order, one-to-one — never combine two titles into one paragraph or split one title across two), then exactly one closing paragraph. Total length must equal the title count + 2. Each title paragraph names the title, says why it earns its spot, and names where it streams when known. Only include a title that genuinely fits the guide\'s genre or premise. Plot\'s voice; paraphrase, never quote reviews or copy synopses; no spoilers, no links, no hashtags, no em or en dashes.'],
  ['sources', 'array of {title, url}', 'Sources you actually consulted. Stored for review only, never shown. Use [] if none.'],
];

export const GUIDE_ARCHETYPE_BRIEFS = {
  best_of: 'A "best of" guide for a genre on a streaming platform. Open with why this genre is worth seeking out on this platform right now, then cover each title in the list (most worth watching first). Only discuss titles in the provided list — they are confirmed streaming on that platform.',
  similar: 'A "if you liked X, watch these next" guide. Open by naming the anchor title and what makes it special, then make the case for each recommendation and how it scratches the same itch.',
  where_to_watch: 'A "where to watch X" guide. Open with the title and a quick sense of why people are searching for it, then cover how/where to watch and a couple of similar picks from the list.',
};

const hasUrl = (s) => /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|tv|net|org|io|co)\b/i.test(s);

// The only URL a social caption may carry: the official YouTube trailer, as
// youtube.com/watch?v=KEY or youtu.be/KEY. Nothing else (no shorts, embeds,
// search pages or other sites).
const YOUTUBE_LINK = /https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})|youtu\.be\/([A-Za-z0-9_-]{11}))(?![A-Za-z0-9_-])(?:[?&][^\s]*)?/g;

/**
 * The canonical watch URL for a YouTube trailer link, or null when the value is
 * not exactly one youtube.com/watch or youtu.be link. Used to compare the link a
 * writer used against the one the pipeline resolved from TMDB.
 */
export const officialTrailerUrl = (value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const [match] = [...text.matchAll(YOUTUBE_LINK)];
  if (!match || match.index !== 0 || match[0] !== text) return null;
  return `https://www.youtube.com/watch?v=${match[1] || match[2]}`;
};

// Instagram's approved CTAs end "at theplot.tv" (the profile link is live
// there), so that one domain is not a URL for Instagram. Any other is.
const PLOT_DOMAIN_ANYWHERE = /(?:https?:\/\/)?(?:www\.)?theplot\.tv(?:\/[^\s]*)?/gi;

// The approved CTAs in marketing/VOICE.md end "at theplot.tv". That is right
// for Instagram, where the profile link is live, but on X and Threads the bare
// domain is a link and hasUrl rejects it. The worker kept carrying the
// Instagram form across: in the 2026-11-09 weekly batch 20 of 31 posts were
// rejected for exactly this tail and nothing else. VOICE.md now spells out the
// X/Threads form, and this is the deterministic backstop for that one known
// shape. It only rewrites the CTA's destination; any other domain, or
// theplot.tv anywhere else in the text, is left for hasUrl to reject.
const PLOT_DOMAIN_CTA = /\s+(?:at|on)\s+(?:https?:\/\/)?(?:www\.)?theplot\.tv\/?(?=[.!?]?(?:\s|$))/gi;
export const stripPlotDomainCta = (text) => text.replace(PLOT_DOMAIN_CTA, (_m, offset, whole) => {
  // "Add to your Plot at theplot.tv." already names Plot, so just drop the
  // destination; "Save it to your watchlist at theplot.tv." needs the brand.
  const sentence = whole.slice(0, offset).split(/[.!?]\s+/).pop();
  return /\bplot\b/i.test(sentence) ? '' : ' with Plot';
});

// Relative time references, and the furthest out each one can still be true.
//
// Added after a T-14 countdown published "Heart of the Beast lands in cinemas
// this Friday" for a release thirteen days away. The planner had handed the
// worker exactly the right data — `when_label: "Friday, September 25"`,
// `days_until: 14` — and the worker compressed it into a relative day that
// pointed at the wrong Friday and contradicted the article the post linked to.
// Nothing mechanical caught it; it surfaced because someone happened to read
// the post. The brief now forbids this, but a brief is guidance and this file
// is the boundary: a weaker model must not be able to reintroduce it.
//
// Each rule fires only when the post itself carries `days_until`, so the posts
// that legitimately say "tonight" or "today" — watch_tonight, now_streaming —
// are unaffected: they are about now, and either carry no horizon or carry 0.
// Note that an absolute date containing a weekday ("Friday, September 25") is
// deliberately NOT matched; only `this`/`next` + a day are.
const RELATIVE_TIME_RULES = [
  { re: /\b(today|tonight)\b/i, maxDays: 0, label: '"today" / "tonight"' },
  { re: /\btomorrow\b/i, maxDays: 1, label: '"tomorrow"' },
  { re: /\b(this|next)\s+(mon|tues?|wed(nes)?|thurs?|fri|satur?|sun)(day)?\b/i, maxDays: 7, label: 'a relative weekday such as "this Friday"' },
  { re: /\b(this|next)\s+(week|weekend)\b/i, maxDays: 7, label: '"this week" / "next week"' },
];

/**
 * Reject a relative day reference the post's own schedule says cannot be right.
 * No-op unless the caller supplies days_until — absent horizon, absent claim.
 */
const relativeTimeErrors = (copy, { days_until: daysUntil, when_label: whenLabel } = {}) => {
  if (typeof daysUntil !== 'number' || !Number.isFinite(daysUntil)) return [];

  const errors = [];
  const fields = { x: copy.x, instagram: copy.instagram, threads: copy.threads, page_title: copy.page_title };
  for (const [field, text] of Object.entries(fields)) {
    if (!text) continue;
    for (const rule of RELATIVE_TIME_RULES) {
      const hit = rule.re.exec(text);
      if (!hit || daysUntil <= rule.maxDays) continue;
      errors.push(
        `${field} says "${hit[0]}" but the release is ${daysUntil} days away` +
        `${whenLabel ? ` (${whenLabel})` : ''} — ${rule.label} is wrong this far out; use the full date`,
      );
    }
  }
  return errors;
};

// Post types whose whole point is that the reader can watch the thing now. The
// voice guide calls naming the platform mandatory for these, and it still
// shipped without one: two cinema-to-home posts went out saying only that the
// film had "made the move to home viewing". A brief could not hold the line, so
// the contract does.
const PLATFORM_REQUIRED = new Set(['now_streaming', 'watch_tonight', 'hidden_gem']);

// A named service, a named platform, or the plain words for a paid digital
// release. "Plus" spelled out counts: Plot writes both Disney+ and Disney Plus.
// fuboTV and MGM+ are US services the watch payload actually returns. A body
// that names them has said where to watch. MGM+ has no trailing word boundary:
// the plus sign is not a word character, so `\b` after it never matches.
const NAMES_A_PLATFORM = new RegExp(
  '\\b(?:Netflix|HBO Max|Max|Disney\\s?(?:\\+|Plus)|Hulu|Peacock|Paramount\\s?(?:\\+|Plus)|Prime Video|Apple TV|Fandango|Shudder|Starz|Google Play|YouTube|Criterion|Mubi|Vudu|BritBox|AMC\\s?(?:\\+|Plus)|Tubi|Plex|Sky|Stan|Binge|Kanopy|fubo(?:TV)?)\\b'
  + '|\\bMGM\\s?\\+'
  + '|\\b(?:rent or buy|to rent|rental|premium video|video on demand|digital(?:ly)? (?:release|purchase|rental))\\b',
  'i',
);

/**
 * These posts must say where to watch. Returns [] for every other post type,
 * and for a call that does not say which type it is.
 */
const platformErrors = (copy, postType) => {
  if (!postType || !PLATFORM_REQUIRED.has(postType)) return [];
  const body = (copy.page_body || []).join(' ');
  if (!body || NAMES_A_PLATFORM.test(body)) return [];
  return [`page_body never says where to watch; a ${postType} post must name the platform, or say it is available to rent or buy`];
};

/**
 * Validate and normalize a worker's copy output.
 * Returns { valid, errors: string[], copy } — `copy` is the normalized object
 * (safe to persist) when valid. Hard failures reject the post; normalization
 * silently fixes mechanical issues (trailing whitespace, # prefixes, over-length X).
 *
 * @param {object} raw      the worker's output
 * @param {object} [context] the post's own facts, for checks the copy alone
 *   cannot settle: `days_until`, `when_label` and `post_type` from the post.
 *   Optional: omitting a field skips its check rather than failing, so every
 *   existing caller keeps working.
 */
export const validateCopy = (raw, context = {}) => {
  const errors = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['copy is not an object'], copy: null };
  }

  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const copy = {
    x: str(raw.x),
    instagram: str(raw.instagram),
    threads: str(raw.threads),
    hashtags: Array.isArray(raw.hashtags)
      ? raw.hashtags.map(h => String(h).trim().replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean)
      : [],
    alt_text: str(raw.alt_text),
    cta_variant: RETIRED_CTA[str(raw.cta_variant)] || str(raw.cta_variant),
    page_title: str(raw.page_title),
    page_body: Array.isArray(raw.page_body)
      ? raw.page_body.map(str).filter(Boolean)
      : (str(raw.page_body) ? [str(raw.page_body)] : []),
    // Optional, internal-only: the sources the worker used. Kept off the public
    // page; surfaced in the veto digest for attribution review.
    sources: Array.isArray(raw.sources)
      ? raw.sources
          .map(s => ({ title: str(s?.title) || str(s?.url), url: str(s?.url) }))
          .filter(s => /^https?:\/\//i.test(s.url))
      : [],
  };

  // Required, non-empty.
  for (const field of ['x', 'instagram', 'threads', 'alt_text', 'page_title']) {
    if (!copy[field]) errors.push(`${field} is empty`);
  }
  // The article must read like a short-to-medium blog post, not a caption.
  if (copy.page_body.length < 3) {
    errors.push(`page_body needs at least 3 paragraphs (got ${copy.page_body.length})`);
  }

  copy.x = stripPlotDomainCta(copy.x);
  copy.threads = stripPlotDomainCta(copy.threads);

  // Hard platform guarantees — the same ones the API path enforced.
  //
  // A social caption that talks about a trailer or teaser must carry the
  // official YouTube trailer link, and no caption may carry any other URL.
  // context.trailer_url is what the pipeline resolved from TMDB (the payload's
  // trailer_url, or the title's official YouTube trailer):
  //   a URL      -> the only video a caption may link; appended when missing
  //   null       -> none is known, so a caption may not mention a trailer
  //   undefined  -> a caller that predates this (a Notion edit to an old
  //                 post): any youtube.com/watch or youtu.be link is accepted
  const trailerRelated = context.post_type === 'trailer'
    || /\b(?:trailer|teaser)s?\b/i.test(`${copy.x} ${copy.instagram} ${copy.threads}`);
  const knownTrailer = context.trailer_url === undefined
    ? undefined
    : officialTrailerUrl(context.trailer_url);
  if (trailerRelated && knownTrailer) {
    // Deterministic backstop: the writer mentioned the trailer but left the
    // link off one caption. The link is known, so add it rather than reject.
    for (const field of ['x', 'instagram', 'threads']) {
      if (copy[field] && !(copy[field].match(YOUTUBE_LINK) || []).length) {
        copy[field] = `${copy[field]}\n\n${knownTrailer}`;
      }
    }
    copy.trailer_url = knownTrailer;
  }
  for (const field of ['x', 'instagram', 'threads']) {
    const links = copy[field].match(YOUTUBE_LINK) || [];
    if (trailerRelated && links.length === 0) {
      errors.push(knownTrailer === null
        ? `${field} mentions a trailer, but no official YouTube trailer is known for this title; remove the trailer mention`
        : `${field} needs the official YouTube trailer link`);
    }
    if (trailerRelated && knownTrailer && links.some((link) => officialTrailerUrl(link) !== knownTrailer)) {
      errors.push(`${field} links a YouTube video that is not the official trailer (${knownTrailer})`);
    }
    const remainder = trailerRelated && knownTrailer !== null ? copy[field].replace(YOUTUBE_LINK, '') : copy[field];
    const checked = field === 'instagram' ? remainder.replace(PLOT_DOMAIN_ANYWHERE, '') : remainder;
    if (hasUrl(checked)) errors.push(`${field} contains a URL (only the official YouTube trailer link is allowed, on trailer-related posts)`);
  }
  if (trailerRelated && copy.x.length > 280) errors.push('x exceeds 280 characters; shorten the caption and keep the complete trailer link');
  if (/#\w/.test(copy.x)) errors.push('x contains a hashtag (not allowed on X)');
  if (/#\w/.test(copy.threads)) errors.push('threads contains a hashtag (not allowed on Threads)');

  if (copy.hashtags.length < 3 || copy.hashtags.length > 5) {
    errors.push(`hashtags must be 3-5 items (got ${copy.hashtags.length})`);
  }
  if (!CTA_VARIANTS.includes(copy.cta_variant)) {
    errors.push(`cta_variant must be one of ${CTA_VARIANTS.join(', ')} (got "${copy.cta_variant}")`);
  }

  errors.push(...relativeTimeErrors(copy, context));
  errors.push(...articleErrors(copy));
  errors.push(...platformErrors(copy, context.post_type));
  errors.push(...socialErrors(copy, { home_kind: context.home_kind }));

  // Normalization that can't fail: keep X within the hard limit.
  if (!trailerRelated && copy.x.length > 280) copy.x = `${copy.x.slice(0, 279)}…`;

  return { valid: errors.length === 0, errors, copy };
};

// Guide posts are web-only long-form articles: no social copy, just a headline
// and a multi-paragraph body (+ optional sources). Stored with empty social
// fields so the render + visibility paths are unchanged; generate.mjs never
// queues a guide to social.
//
// page_body's paragraph count must equal nTitles + 2 (intro + one per title +
// close) — that exact 1:1 alignment with tmdb_refs is what lets the renderer
// place each title's image next to its paragraph instead of only in an
// end-of-article grid. nTitles comes from the manifest pull.mjs wrote (the
// post's tmdb_refs.length at brief time); if it's ever unavailable, fall back
// to the old loose 5-16 bound rather than rejecting everything.
export const validateGuide = (raw, nTitles) => {
  const errors = [];
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const page_title = str(raw?.page_title);
  const page_body = Array.isArray(raw?.page_body)
    ? raw.page_body.map(str).filter(Boolean)
    : (str(raw?.page_body) ? [str(raw.page_body)] : []);
  const sources = Array.isArray(raw?.sources)
    ? raw.sources.map(s => ({ title: str(s?.title) || str(s?.url), url: str(s?.url) }))
        .filter(s => /^https?:\/\//i.test(s.url))
    : [];

  if (!page_title) errors.push('page_title is empty');
  const expected = Number.isInteger(nTitles) && nTitles > 0 ? nTitles + 2 : null;
  // TRAILER: lines sit between the prose paragraphs and do not count toward
  // the intro + one-per-title + close shape the renderer pairs with posters.
  const proseBody = page_body.filter((p) => !isTrailerBlock(p));
  if (expected != null) {
    if (proseBody.length !== expected) {
      errors.push(`page_body must have exactly ${expected} paragraphs — 1 intro + ${nTitles} titles + 1 close (got ${proseBody.length})`);
    }
  } else {
    if (proseBody.length < 5) errors.push(`page_body needs at least 5 paragraphs (got ${proseBody.length})`);
    if (proseBody.length > 16) errors.push(`page_body is too long (${proseBody.length} paragraphs; max 16)`);
  }
  if (page_body.some(p => !isTrailerBlock(p) && hasUrl(p))) errors.push('page_body contains a URL (links are added at render from tmdb_refs)');
  errors.push(...articleErrors({ page_title, page_body }, { guide: true }));

  return {
    valid: errors.length === 0,
    errors,
    copy: {
      page_title, page_body, sources, cta_variant: 'none', x: '', instagram: '', threads: '', hashtags: [], alt_text: null,
      // Only ever set when page_body's shape is verified 1:1 against tmdb_refs —
      // the renderer trusts this flag instead of re-deriving it from length alone.
      inline_titles: expected != null && proseBody.length === expected,
    },
  };
};

// Conversation posts use a title card on Threads + X: a single genuine
// question, no article or hashtags. The worker returns { question }. We store it
// as x + threads so the publish path is unchanged.
export const validateConversation = (raw) => {
  const errors = [];
  const question = String(raw?.question ?? raw?.x ?? '').trim();
  if (!question) errors.push('question is empty');
  if (question && !/\?\s*$/.test(question)) errors.push('question must end on a question mark');
  if (/\bno wrong answers\b/i.test(question)) errors.push('question uses the retired closer "No wrong answers"');
  if (hasUrl(question)) errors.push('question contains a URL (not allowed)');
  if (/#\w/.test(question)) errors.push('question contains a hashtag (not allowed)');
  errors.push(...socialErrors({ x: question }));

  const q = question.length > 280 ? `${question.slice(0, 279)}…` : question;
  return {
    valid: errors.length === 0,
    errors,
    copy: { x: q, threads: q, cta_variant: 'none', hashtags: [], alt_text: null },
  };
};
