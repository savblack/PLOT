// Decide from a typed sentence: "a funny movie under two hours from the 90s"
// becomes the same PickerOptions the mood card's chips set.
//
// Two readers, in this order:
//
//   1. Plain rules (readPickerText). The clear parts of a request are a small,
//      closed vocabulary: movie or show, a length, a decade, a language, a
//      rating, where it streams, and the nine moods by their everyday names.
//      Rules read those the same way every time, on any device, instantly.
//   2. The phone's own language model (Apple Intelligence), asked ONE question:
//      which mood is this? Only when the rules found no mood and there are
//      words left over ("something to take my mind off things"). It runs on the device, so
//      it costs nothing and the words never leave the phone.
//
// Why the model is not asked to read the whole sentence: it was tried (16 Dec
// 2026, scripts/decide-from-text/try.mjs, on the real model). Given the whole
// form it got 12 of 27 sentences right, because it fills in fields nobody
// mentioned: "something from the 90s" came back in English, thrilling and
// "anywhere". Asked only whether there is a mood, and which one, it read 14
// of 19 vague sentences acceptably, and its misses were "no mood" rather than
// a wrong one.
//
// The model never names a title and nothing it writes is shown to the viewer.
// Its answer is still untrusted input: moodsFromAnswer() keeps only moods
// from the fixed list.
//
// The model is iPhone only, by decision (Savannah, 16 Dec 2026: a model on web
// would be a paid service per request). The model call is the app's job
// (apps/mobile/modules/plot-language-model); it is handed in as `askModel`, so
// nothing here knows about the platform. Web has the field too (18 Dec 2026,
// TonightView.jsx) and hands in no model: the rules alone, which cost nothing
// and send nothing anywhere. English only: the rules are English words, like
// the rest of the app's copy.

import { MOOD_GENRES, MOODS } from './moodGenres.js';
import { getConfig } from './config.js';
import { reportActionFailure, FAILED_ACTIONS } from './actionFailures.js';
import {
  defaultPickerOptions, PICKER_RUNTIMES, PICKER_EPISODE_RUNTIMES, PICKER_MIN_SCORES,
} from './tonightPicker.js';

/** @typedef {import('./moodGenres.js').Mood} Mood */
/** @typedef {import('./tonightPicker.js').PickerOptions} PickerOptions */

/** Longest sentence read. The field stops accepting text here. */
export const PICKER_TEXT_MAX = 160;

/** Most moods one sentence may set, so a long one cannot light every chip. */
const MAX_MOODS = 3;

/** What "short" or "quick" means when no number is given. */
const SHORT = { movie: 90, tv: 30 };

/**
 * The sentence as it is read: one line, trimmed, capped.
 * @param {unknown} text
 * @returns {string}
 */
export function cleanPickerText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, PICKER_TEXT_MAX);
}

// ── The rules ───────────────────────────────────────────────────────────────
// Each rule is a pattern and what it means. A rule that matches is cut out of
// the sentence, so a later rule cannot read the same words again ("true
// crime" is a documentary, and must not also count as "crime").

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
const NUM = String.raw`(\d+(?:\.\d+)?|an?|one|two|three|four)`;
/** @param {string} word */
const toNumber = (word) => NUMBER_WORDS[word] ?? Number(word);

/**
 * Mood words, most specific first. Checked in this order, so "true crime" is
 * taken before "crime" and "romantic comedy" lights two chips.
 * @type {Array<[RegExp, Mood[]]>}
 */
const MOOD_RULES = [
  [/\btrue[- ]crime\b/, ['trueStory']],
  [/\brom[- ]?coms?\b|\bromantic comed(?:y|ies)\b/, ['romantic', 'funny']],
  [/\bsci[- ]?fi\b|\bscience[- ]fiction\b|\bfantasy\b|\bmind[- ]?bending\b|\btrippy\b|\btime[- ]travel\b|\bdystopian\b|\bfuturistic\b|\bspace\b|\baliens?\b/, ['mindBending']],
  [/\bdocumentar(?:y|ies)\b|\bdocu[- ]?series\b|\bdocs?\b|\btrue stor(?:y|ies)\b|\bnon[- ]?fiction\b/, ['trueStory']],
  [/\banimated\b|\banimation\b|\banime\b|\bcartoons?\b/, ['animated']],
  [/\bfunny\b|\bcomed(?:y|ies)\b|\bcomedic\b|\bhilarious\b|\blaughs?\b|\bsitcoms?\b|\blight[- ]?hearted\b|\bsilly\b|\bwitty\b|\bcheer (?:me|us) up\b/, ['funny']],
  [/\bromantic\b|\bromances?\b|\blove stor(?:y|ies)\b|\bdate night\b/, ['romantic']],
  [/\bthrillers?\b|\bthrilling\b|\bgripping\b|\bcrime\b|\bmyster(?:y|ies)\b|\bwhodun+its?\b|\bsuspense(?:ful)?\b|\btense\b|\bdetective\b|\bheists?\b|\bnoir\b|\bmurder\b/, ['gripping']],
  [/\bscary\b|\bhorror\b|\bcreepy\b|\bspooky\b|\bfrightening\b|\bterrifying\b|\bslashers?\b|\bhaunted\b|\bzombies?\b/, ['scary']],
  [/\bdramas?\b|\bdramatic\b|\bmoving\b|\bemotional\b|\btear[- ]?jerkers?\b|\bheartfelt\b|\bheartbreaking\b|\btouching\b|\bsad\b/, ['moving']],
  [/\baction(?:[- ]packed)?\b|\badventures?\b|\badventurous\b|\bepic\b|\bsuperhero(?:es)?\b|\bmartial arts\b/, ['adventurous']],
];

/** @type {Array<[RegExp, string]>} Languages by name, plus the words that imply one. */
const LANGUAGE_RULES = [
  [/\benglish\b/, 'en'], [/\bfrench\b/, 'fr'], [/\bspanish\b/, 'es'],
  [/\bkorean\b|\bk[- ]?dramas?\b/, 'ko'], [/\bjapanese\b/, 'ja'],
  [/\bhindi\b|\bbollywood\b/, 'hi'], [/\bitalian\b/, 'it'], [/\bgerman\b/, 'de'],
];

/** @type {Array<[RegExp, 'recent'|'2010s'|'2000s'|'1990s'|'classic']>} */
const ERA_RULES = [
  [/\b(?:19)?90'?s\b|\bnineties\b/, '1990s'],
  [/\b2010'?s\b|\btwenty[- ]tens\b/, '2010s'],
  [/\b2000'?s\b|\bnoughties\b|\baughts\b|\b00'?s\b/, '2000s'],
  [/\b(?:19)?[2-8]0'?s\b|\b(?:twenties|thirties|forties|fifties|sixties|seventies|eighties)\b|\bclassics?\b|\bold(?:er|ies)?\b|\bblack[- ]and[- ]white\b|\bvintage\b|\bgolden age\b/, 'classic'],
  [/\brecent(?:ly)?\b|\bnew(?:er|est)?\b|\blatest\b|\blast (?:few|couple of) years\b|\b(?:this|last) year\b/, 'recent'],
];

/** @type {Array<[RegExp, number]>} Highest bar first. */
const QUALITY_RULES = [
  [/\b(?:the |very )?best\b|\bmasterpieces?\b|\b(?:critically )?acclaimed\b|\baward[- ]winning\b|\boscar[- ]?(?:winning|winners?)?\b|\btop[- ]rated\b|\bmust[- ]see\b/, 8],
  [/\bhighly[- ]rated\b|\bgreat\b|\bexcellent\b|\bbrilliant\b|\b(?:very|really) good\b/, 7],
  [/\bgood\b|\bwell[- ]rated\b|\bwell[- ]reviewed\b|\bdecent\b|\bsolid\b/, 6],
];

// Words that carry no request of their own. What is left after the rules and
// these is what the rules did not understand.
const FILLER = new Set(`a an the some something anything thing things one ones
  i i'd i'm im we we'd we're me my us our you your it it's its that that's this these those
  to for of in on at with from by about as into and or but so not no
  is are be was am do does can could would should will may might
  want wanted wants need like love looking look find get give pick choose show suggest recommend
  watch watching see seeing put play tonight today now later evening night weekend
  please just really very kind sort type bit maybe perhaps up mood feel feeling
  what's whats what which there any more most much many few`.split(/\s+/));

/**
 * @typedef {Object} PickerTextRead
 * @property {PickerOptions} options The default request with everything the sentence set.
 * @property {string[]} matched Names of the fields the sentence set (for analytics; never the words).
 * @property {Mood[]} moods The moods found, in the order they were said.
 * @property {boolean} unread True when words were left over that no rule understood.
 */

/**
 * Read a sentence with the rules. Starts from the default request, not the
 * chips already on screen: a typed sentence is a whole request, and "a scary
 * show" should not inherit the last pick's 90s filter.
 *
 * @param {unknown} text
 * @param {{ hasServices?: boolean, hasWatchlist?: boolean, now?: Date }} [ctx]
 * @returns {PickerTextRead}
 */
export function readPickerText(text, { hasServices = false, hasWatchlist = false, now = new Date() } = {}) {
  let rest = ` ${cleanPickerText(text).toLowerCase().replace(/[’‘]/g, "'").replace(/½/g, '.5')} `;
  /** Cut a match out of the sentence and return it. @param {RegExp} re */
  const take = (re) => {
    const m = rest.match(re);
    if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(/** @type {number} */ (m.index) + m[0].length)}`;
    return m;
  };
  /** Cut every match out. @param {RegExp} re */
  const takeAll = (re) => { let any = false; while (take(re)) any = true; return any; };

  const options = defaultPickerOptions({ hasServices });
  /** @type {string[]} */
  const matched = [];

  // Not a rating word: "feel-good" is a mood, and the model's to read.
  const feelGood = /\bfeel[- ]good\b/.test(rest);

  // Where: before the type, so "tv" in "my tv subscriptions" is not a show.
  if (take(/\b(?:(?:on|from|in|off) )?my (?:watch ?list|list|saved(?: titles| list)?)\b|\b(?:i(?:'ve| have)? )?saved\b|\bwatch ?list\b/)) {
    if (hasWatchlist) { options.onlyWatchlist = true; matched.push('where'); }
  } else if (take(/\b(?:doesn't|does not|don't|do not) (?:matter|care) where(?: it(?:'s| is) streaming| it streams)?\b|\b(?:on )?any(?:where| service| platform)\b|\bto (?:rent|buy)\b/)) {
    options.onlyServices = false;
    matched.push('where');
  } else if (take(/\b(?:on |from )?(?:my|our) (?:(?:streaming )?services?|streaming(?: apps?| subscriptions?)?|subscriptions?|apps)\b|\bi (?:already have|pay for|subscribe to)\b|\bstreaming services?\b/)) {
    if (hasServices) { options.onlyServices = true; matched.push('where'); }
  }

  // Show formats, before the type: each one also says "a show".
  /** @type {PickerOptions['tvFormat']} */
  let format = 'any';
  if (take(/\bmini[- ]?series\b|\blimited series\b/)) format = 'miniseries';
  else if (take(/\b(?:one|1|a single|single)[- ]season\b/)) format = 'oneSeason';
  else if (take(/\b(?:a few|few|several|multiple|many|lots of) seasons\b|\blong[- ]running\b/)) format = 'multiSeason';

  // Languages, before moods: "k-drama" is Korean and a show, not the Moving chip.
  const kDrama = /\bk[- ]?dramas?\b/.test(rest);
  const anime = /\banime\b/.test(rest);
  for (const [re, code] of LANGUAGE_RULES) {
    if (take(re)) { options.language = code; matched.push('language'); break; }
  }
  if (anime && !options.language) { options.language = 'ja'; matched.push('language'); }

  // Type. Both said ("a movie or a show"): whichever came first.
  const movieAt = rest.search(/\b(?:movies?|films?|flicks?|features?)\b/);
  const showAt = rest.search(/\b(?:tv|television|shows?|series|sitcoms?|seasons?|episodes?|binge(?:able)?)\b/);
  const saidShow = format !== 'any' || kDrama || /\bdocu[- ]?series\b/.test(rest);
  if (movieAt !== -1 && (showAt === -1 || movieAt < showAt) && !saidShow) {
    matched.push('type');
  } else if (showAt !== -1 || saidShow) {
    options.mediaType = 'tv';
    matched.push('type');
  }
  const tv = options.mediaType === 'tv';
  if (tv && format !== 'any') { options.tvFormat = format; matched.push('format'); }

  // Length. "Over two hours" and "long" set nothing: the picker only has an
  // upper limit. Episode words are cut with the number they belong to.
  const UNIT = String.raw`(?:[- ]?(?:long|or less|or under|max|tops))?`;
  let minutes = null;
  const atLeast = take(new RegExp(String.raw`\b(?:over|more than|longer than|at least) ${NUM}(?: and a half)?[- ]?(?:h|hrs?|hours?|m|mins?|minutes?)\b`));
  if (!atLeast) {
    const andHalf = take(new RegExp(String.raw`\b${NUM}(?:[- ]and[- ]a[- ]half) hours?${UNIT}\b|\b(?:an? )?hour and a half${UNIT}\b`));
    const half = !andHalf && take(new RegExp(String.raw`\bhalf(?: an|[- ]an)?[- ]hour${UNIT}\b|\b30[- ]?min(?:ute)?s?${UNIT}\b`));
    const hours = !andHalf && !half && take(new RegExp(String.raw`\b${NUM}[- ]?(?:h|hrs?|hours?)${UNIT}\b`));
    const mins = !andHalf && !half && !hours && take(new RegExp(String.raw`\b(\d{2,3})[- ]?(?:m|mins?|minutes?)${UNIT}\b`));
    if (andHalf) minutes = (andHalf[1] ? toNumber(andHalf[1]) : 1) * 60 + 30;
    else if (half) minutes = 30;
    else if (hours) minutes = Math.round(toNumber(hours[1]) * 60);
    else if (mins) minutes = Number(mins[1]);
    else if (take(/\bshort(?:er|ish)?\b|\bquick\b|\bbrief\b/)) minutes = SHORT[options.mediaType];
  }
  takeAll(/\b(?:under|less than|shorter than|up to|at most|within|no (?:longer|more) than|max(?:imum)?|about|around|only)\b/);
  const budget = lengthBudget(minutes, tv ? PICKER_EPISODE_RUNTIMES : PICKER_RUNTIMES);
  if (budget != null) {
    if (tv) options.maxEpisodeRuntime = budget; else options.maxRuntime = budget;
    matched.push('length');
  }

  // Era. A plain year counts when it falls in one of the picker's eras.
  let era = null;
  for (const [re, id] of ERA_RULES) {
    if (take(re)) { era = id; break; }
  }
  const year = !era && take(/\b(19\d\d|20\d\d)\b/);
  if (year) era = eraForYear(Number(year[1]), now.getFullYear());
  if (era) { options.era = era; matched.push('era'); }

  // Rating: a number ("rated 7 or higher", "8+") or a word.
  takeAll(/\bfeel[- ]good\b/);
  const score = take(/\b(?:rated |rating (?:of |above |over )?|above |over |at least )?(\d)(?:\.\d)?(?: ?\+| ?\/ ?10| or (?:higher|above|more|better)| and (?:up|above)| stars?)(?=\W)|\brated (\d)\b/);
  let minScore = score ? scoreFloor(Number(score[1] ?? score[2])) : null;
  if (!score) {
    for (const [re, min] of QUALITY_RULES) {
      if (take(re)) { minScore = min; break; }
    }
  }
  if (minScore != null) { options.minScore = minScore; matched.push('score'); }

  // Kids.
  if (take(/\b(?:for |with )?(?:the |my |our )?(?:kids?|children|child|toddlers?|little ones?|whole family|family)\b(?:[- ]friendly)?/)) {
    options.hideKids = false;
    matched.push('kids');
  }

  // Moods.
  /** @type {Mood[]} */
  const moods = [];
  for (const [re, found] of MOOD_RULES) {
    if (takeAll(new RegExp(re.source))) for (const m of found) if (!moods.includes(m)) moods.push(m);
  }
  const kept = moods.slice(0, MAX_MOODS);
  if (kept.length) {
    options.genreIds = genreIdsForMoods(kept, options.mediaType);
    matched.push('moods');
  }

  // What nobody understood. Type words are filler by now: they were read above.
  const left = rest
    .replace(/\b(?:movies?|films?|flicks?|features?|tv|television|shows?|series|sitcoms?|seasons?|episodes?|binge(?:able)?)\b/g, ' ')
    .split(/[^a-z0-9']+/)
    .filter(w => w.length > 1 && !FILLER.has(w));

  return { options, matched, moods: kept, unread: feelGood || left.length > 0 };
}

/**
 * The genre ids the mood chips set for these moods, so the chips light up to
 * match what was typed.
 * @param {Mood[]} moods
 * @param {'movie'|'tv'} mediaType
 */
function genreIdsForMoods(moods, mediaType) {
  return [...new Set(moods.flatMap(m => MOOD_GENRES[m][mediaType]))];
}

/**
 * The smallest length budget that still covers what was asked for: "under
 * two hours" is the 120 budget, and so is "about 100 minutes". A request
 * longer than the longest budget means any length.
 * @param {unknown} minutes
 * @param {Array<number|null>} budgets PICKER_RUNTIMES or PICKER_EPISODE_RUNTIMES
 * @returns {number|null}
 */
export function lengthBudget(minutes, budgets) {
  const asked = Number(minutes);
  if (minutes == null || !Number.isFinite(asked) || asked <= 0) return null;
  const fits = budgets.filter(b => b != null && b >= asked).sort((a, b) => /** @type {number} */ (a) - /** @type {number} */ (b));
  return fits[0] ?? null;
}

/**
 * The picker's era for a year, or null when the year is in none of them
 * (2020 up to three years ago has no era of its own).
 * @param {number} year
 * @param {number} thisYear
 */
function eraForYear(year, thisYear) {
  if (year > thisYear) return null;
  if (year >= thisYear - 2) return 'recent';
  if (year >= 2010 && year <= 2019) return '2010s';
  if (year >= 2000 && year <= 2009) return '2000s';
  if (year >= 1990 && year <= 1999) return '1990s';
  if (year <= 1989) return 'classic';
  return null;
}

/** The highest score the picker offers that is not above what was asked. @param {number} asked */
function scoreFloor(asked) {
  const floors = PICKER_MIN_SCORES.filter(s => s != null && s <= asked);
  return floors.length ? Math.max(.../** @type {number[]} */ (floors)) : null;
}

// ── The model's one question ────────────────────────────────────────────────

const NO_MOOD = 'none';

/**
 * One field of a form the model fills in.
 * @typedef {Object} PickerTextField
 * @property {string} name
 * @property {string} description Told to the model. Not shown to anyone.
 * @property {'choice'|'choices'|'int'|'bool'} kind
 * @property {string[]} [choices] For 'choice' and 'choices'.
 * @property {number} [max] Most items ('choices') or largest value ('int').
 * @property {number} [min] Smallest value ('int').
 */

/** What the model is told before it sees the sentence. */
export const PICKER_MOOD_INSTRUCTIONS = [
  'Someone is choosing a movie or TV show to watch and has described what they feel like.',
  'Say whether they described a mood or kind of story, and if so which one from the list fits best.',
  'funny = comedy, something light or cheering. romantic = romance. gripping = thriller, crime, mystery, suspense. scary = horror. moving = drama, emotional. adventurous = action, adventure, excitement, westerns. mindBending = science fiction, fantasy, strange. trueStory = documentary, real events. animated = animation.',
  `Answer false and ${NO_MOOD} when the request is not about what to watch, or only gives facts such as a date, a length or where to watch. Do not guess. Never suggest titles.`,
].join(' ');

/**
 * The form for the mood question. One mood only: asked for a second, the
 * model fills it in whether or not the sentence had one (it answered
 * "animated" to almost everything). The yes/no question comes first, and a
 * mood only counts when it is yes, which is what stops "a show from the 90s I
 * might have missed" coming back as a documentary.
 * @returns {PickerTextField[]}
 */
export function pickerMoodFields() {
  return [
    { name: 'describesMood', kind: 'bool',
      description: 'True only when the request describes a feeling, a mood, a genre or a kind of story to watch. False when it does not, or is not about what to watch.' },
    { name: 'mood', kind: 'choice', choices: [NO_MOOD, ...MOODS],
      description: `When describesMood is true, the one mood that fits best. Otherwise ${NO_MOOD}.` },
  ];
}

/**
 * The mood in the model's reply, as a list of none or one. The reply is asked
 * for as JSON and held to the form, but anything that is not a mood from the
 * list is dropped, and a reply that is not an object is no answer. Never
 * throws.
 * @param {unknown} reply The model's reply: a JSON string, or the parsed object.
 * @returns {Mood[]}
 */
export function moodsFromAnswer(reply) {
  let answer = reply;
  if (typeof reply === 'string') {
    try { answer = JSON.parse(reply); } catch { return []; }
  }
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return [];
  const { describesMood, mood } = /** @type {Record<string, unknown>} */ (answer);
  return describesMood === true && MOODS.includes(/** @type {Mood} */ (mood)) ? [/** @type {Mood} */ (mood)] : [];
}

// ── Both together ───────────────────────────────────────────────────────────

/**
 * @typedef {Object} PickerTextRequest
 * @property {PickerOptions} options
 * @property {string[]} matched Field names the sentence set.
 * @property {boolean} usedModel True when the mood came from the model.
 */

/**
 * Turn a sentence into a request. Rules first; the model only for a mood the
 * rules could not find. Resolves null when there is nothing to act on, which
 * the screen says as "could not work that out". Never rejects: a model that
 * is missing, slow to load or failing just means the rules' reading stands.
 *
 * @param {unknown} text
 * @param {{
 *   hasServices?: boolean,
 *   hasWatchlist?: boolean,
 *   askModel?: ((instructions: string, prompt: string, fields: PickerTextField[]) => Promise<unknown>) | null,
 * }} [ctx] `askModel` resolves the model's reply (JSON string or object). Leave it out where there is no model.
 * @returns {Promise<PickerTextRequest | null>}
 */
export async function pickerRequestFromText(text, { hasServices = false, hasWatchlist = false, askModel = null } = {}) {
  const prompt = cleanPickerText(text);
  if (!prompt) return null;
  const read = readPickerText(prompt, { hasServices, hasWatchlist });
  let usedModel = false;
  if (askModel && !read.moods.length && read.unread) {
    try {
      const moods = moodsFromAnswer(await askModel(PICKER_MOOD_INSTRUCTIONS, prompt, pickerMoodFields()));
      if (moods.length) {
        read.options.genreIds = genreIdsForMoods(moods, read.options.mediaType);
        read.matched.push('moods');
        usedModel = true;
      }
    } catch { /* the rules' reading stands */ }
  }
  return read.matched.length ? { options: read.options, matched: read.matched, usedModel } : null;
}

/**
 * What the Decide screen calls when a sentence is submitted: read it, and
 * count it. Understood: `tonight_request_described`, with which parts of the
 * request were set and never the sentence. Not understood: `action_failed`
 * (tonight_describe). Fired here so any surface that adds the box counts the
 * same action once. An empty field is not an attempt and is not counted.
 *
 * @param {unknown} text
 * @param {Parameters<typeof pickerRequestFromText>[1]} [ctx]
 * @returns {Promise<PickerTextRequest | null>}
 */
export async function describePickerRequest(text, ctx) {
  if (!cleanPickerText(text)) return null;
  const request = await pickerRequestFromText(text, ctx);
  if (!request) {
    reportActionFailure(FAILED_ACTIONS.TONIGHT_DESCRIBE, null, { kind: 'no_data' });
    return null;
  }
  try {
    getConfig().onTonightPicker?.({
      action: 'described',
      fields: request.matched,
      field_count: request.matched.length,
      used_model: request.usedModel,
      media_type: request.options.mediaType,
    });
  } catch { /* analytics is best-effort */ }
  return request;
}
