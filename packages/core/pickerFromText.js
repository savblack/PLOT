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
// Then a third step, with no model in it: what the request is about. Words the
// rules did not read ("movies about zoos") are looked up as TMDB keywords by
// exact name, and a pick must carry the keyword. A subject that TMDB has no
// keyword for is left out, as before. This is the one part of the sentence
// that leaves the device: the subject words go to TMDB's keyword search
// through Plot's own proxy, like any title search. Nothing stores them.
//
// And a fourth, also with no model: "a show like Succession". The words after
// "like" are searched as a title (the app's own title search), and only a
// title whose name is exactly those words counts. Picks then come from TMDB's
// recommendations for it (tonightPicker.js). The title words go to TMDB the
// way a search does.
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
import { subjectKeywordIds } from './keywordGenres.js';
import { tmdb, getTmdbRegion } from './tmdb.js';
import { providerServiceName } from './availability.js';
import {
  defaultPickerOptions, pickerService, PICKER_RUNTIMES, PICKER_EPISODE_RUNTIMES, PICKER_MIN_SCORES, PICKER_MAX_SUBJECTS,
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

/** Two moods with "or" between them ("thriller or horror"): either will do. */
const ANY_MOOD = MOOD_RULES.map(([re]) => `(?:${re.source})`).join('|');
const MOODS_OR = new RegExp(String.raw`(?:${ANY_MOOD})(?: [a-z'-]+){0,2} or (?:[a-z'-]+ ){0,2}(?:${ANY_MOOD})`);

/** @type {Array<[RegExp, string]>} Languages by name, plus the words that imply one. */
const LANGUAGE_RULES = [
  [/\benglish\b/, 'en'], [/\bfrench\b/, 'fr'], [/\bspanish\b/, 'es'],
  [/\bk(?:orean)?[- ]?dramas?\b|\bkorean\b/, 'ko'], [/\bjapanese\b/, 'ja'],
  [/\bhindi\b|\bbollywood\b/, 'hi'], [/\bitalian\b/, 'it'], [/\bgerman\b/, 'de'],
];

/**
 * A decade before the 1990s is that decade ("80s" is 1980 to 1989, a typed-only
 * era: PICKER_DECADES). "Classic" and "old" are everything before 1990.
 * @type {Array<[RegExp, string]>}
 */
const ERA_RULES = [
  [/\b(?:19)?90'?s\b|\bnineties\b/, '1990s'],
  [/\b2010'?s\b|\btwenty[- ]tens\b/, '2010s'],
  [/\b2000'?s\b|\bnoughties\b|\baughts\b|\b00'?s\b/, '2000s'],
  [/\b(?:19)?80'?s\b|\beighties\b/, '1980s'],
  [/\b(?:19)?70'?s\b|\bseventies\b/, '1970s'],
  [/\b(?:19)?60'?s\b|\bsixties\b/, '1960s'],
  [/\b(?:19)?50'?s\b|\bfifties\b/, '1950s'],
  [/\b(?:19)?40'?s\b|\bforties\b/, '1940s'],
  [/\b(?:19)?30'?s\b|\bthirties\b/, '1930s'],
  [/\b(?:19)?20'?s\b|\btwenties\b/, '1920s'],
  [/\bclassics?\b|\bold(?:er|ies)?\b|\bblack[- ]and[- ]white\b|\bvintage\b|\bgolden age\b/, 'classic'],
  // "New" is not an era in a place name ("set in New York") or "New Year".
  [/\brecent(?:ly)?\b|\bnew(?:er|est)?\b(?! (?:york|orleans|zealand|jersey|mexico|england|delhi|hampshire|guinea|caledonia|south wales|year'?s?)\b)|\blatest\b|\blast (?:few|couple of) years\b|\b(?:this|last) year\b/, 'recent'],
];

/** @type {Array<[RegExp, number]>} Highest bar first. */
const QUALITY_RULES = [
  [/\b(?:the |very )?best\b|\bmasterpieces?\b|\b(?:critically )?acclaimed\b|\baward[- ]winning\b|\boscar[- ]?(?:winning|winners?)?\b|\btop[- ]rated\b|\bmust[- ]see\b/, 8],
  [/\bhighly[- ]rated\b|\bgreat\b|\bexcellent\b|\bbrilliant\b|\b(?:very|really) good\b/, 7],
  [/\bgood\b|\bwell[- ]rated\b|\bwell[- ]reviewed\b|\bdecent\b|\bsolid\b/, 6],
];

/**
 * Streaming services by the names people type. Names only: the provider ids
 * come from TMDB's provider list for the viewer's region (findPickerService),
 * where `provider` is matched against TMDB's name with its ad tier taken off.
 * `bare`: the name alone is enough ("netflix comedies"). The others need "on"
 * or "from" in front ("on max"), since the word means something else alone.
 * @type {Record<string, { said: string, provider: RegExp, bare: boolean }>}
 */
const SERVICES = {
  netflix: { said: 'netflix', provider: /^netflix$/i, bare: true },
  hulu: { said: 'hulu', provider: /^hulu$/i, bare: true },
  max: { said: String.raw`hbo max|hbo|max`, provider: /^(?:hbo )?max$/i, bare: false },
  disney: { said: String.raw`disney ?\+|disney plus|disney`, provider: /^disney(?: plus| ?\+)$/i, bare: false },
  prime: { said: String.raw`(?:amazon )?prime video|amazon prime|amazon|prime`, provider: /^amazon prime video$/i, bare: false },
  apple: { said: String.raw`apple tv ?\+|apple tv plus|apple tv`, provider: /^apple tv(?: plus| ?\+)?$/i, bare: false },
  paramount: { said: String.raw`paramount ?\+|paramount plus|paramount`, provider: /^paramount(?: plus| ?\+)/i, bare: false },
  peacock: { said: 'peacock', provider: /^peacock/i, bare: true },
  crunchyroll: { said: 'crunchyroll', provider: /^crunchyroll$/i, bare: true },
  shudder: { said: 'shudder', provider: /^shudder$/i, bare: true },
  tubi: { said: 'tubi', provider: /^tubi/i, bare: true },
  mubi: { said: 'mubi', provider: /^mubi$/i, bare: true },
  britbox: { said: 'britbox', provider: /^britbox/i, bare: true },
  pluto: { said: String.raw`pluto(?: tv)?`, provider: /^pluto tv$/i, bare: false },
  starz: { said: 'starz', provider: /^starz$/i, bare: false },
  stan: { said: 'stan', provider: /^stan$/i, bare: false },
  binge: { said: 'binge', provider: /^binge$/i, bare: false },
  kanopy: { said: 'kanopy', provider: /^kanopy$/i, bare: true },
};
/** Every service name, for the "on ..." form. Longest names come first inside each entry. */
const SERVICE_NAMES = Object.values(SERVICES).map(s => s.said).join('|');
/** "On Netflix", "streaming on Hulu", "from Disney+". */
const SERVICE_ON = new RegExp(String.raw`\b(?:(?:streaming|available|watch(?:able)?) )?(?:on|from) (?:${SERVICE_NAMES})(?![a-z0-9+])`);

/**
 * The service a phrase names, by its key in SERVICES.
 * @param {string} phrase
 * @returns {string|null}
 */
function serviceKey(phrase) {
  const name = phrase.replace(/^(?:(?:streaming|available|watch(?:able)?) )?(?:on|from) /, '');
  return Object.keys(SERVICES).find(key => new RegExp(String.raw`^(?:${SERVICES[key].said})$`).test(name)) ?? null;
}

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
 * @property {string[]} subjects Left-over phrases that may say what it is about ("zoos"), most likely first.
 * @property {string|null} like The words after "like", when they may name a title ("succession").
 * @property {string|null} maybeLike The words after "like" when the rules read all of them but they look like a
 *   title ("scary movie"). Still in the sentence; a title search decides.
 * @property {string|null} service The streaming service named ("on Netflix"), as a key for findPickerService.
 */

/**
 * Read a sentence with the rules. Starts from the default request, not the
 * chips already on screen: a typed sentence is a whole request, and "a scary
 * show" should not inherit the last pick's 90s filter.
 *
 * @param {unknown} text
 * @param {{ hasServices?: boolean, hasWatchlist?: boolean, now?: Date, assumeType?: 'movie'|'tv', titleAfterLike?: boolean, servicesByDefault?: boolean }} [ctx]
 *   `servicesByDefault`: false starts from every service even when the viewer has services saved; "on my
 *   services" still narrows it. Search uses false: it looks everywhere unless asked not to.
 *   `assumeType`: what to pick when the sentence does not say movie or show (the kind of the title in
 *   "like Succession"). Lengths and moods are read for that kind.
 *   `titleAfterLike`: the words after "like" are known to be a title, so they are cut out whatever they say.
 * @returns {PickerTextRead}
 */
export function readPickerText(text, { hasServices = false, hasWatchlist = false, now = new Date(), assumeType = 'movie', titleAfterLike = false, servicesByDefault = true } = {}) {
  // As typed, to see capitals and quotes; `rest` is the same text in lower case.
  const typed = ` ${cleanPickerText(text).replace(/[’‘]/g, "'").replace(/[“”]/g, '"')} `;
  let rest = typed.toLowerCase();

  // "Like Succession", before anything else: a title's words are not a
  // request ("like The Good Place" does not ask for a good rating). Up to the
  // next clause. Not "I'd like a comedy".
  //
  // Words the rules cannot read in full are taken as a title straight away.
  // Words they can read in full are either a title ("like Scary Movie", "like
  // It") or a description ("like a thriller"), and only a title search can
  // tell. Those are left in the sentence and offered as `maybeLike` when they
  // look like a title; pickerRequestFromText searches, and reads the sentence
  // again with `titleAfterLike` once a title of exactly that name is found.
  let like = null;
  let maybeLike = null;
  const named = rest.match(new RegExp(String.raw` (\S+ )?(?:like|similar to) (.+?)(?= (?:but|under|less than|shorter than|from the|on my|on any|about|with|featuring|involving|that's|that is|only|for the|for my)\b| (?:streaming |available )?on (?:${SERVICE_NAMES})(?![a-z0-9+])|[,.;!?]| $)`));
  if (named && !LIKE_AS_VERB.has((named[1] ?? '').trim())) {
    const end = /** @type {number} */ (named.index) + named[0].length;
    const asTyped = typed.slice(end - named[2].length, end).trim();
    const words = named[2].replace(/^["']+|["']+$/g, '').trim();
    if (words && (titleAfterLike || readPickerText(words, { now }).unread)) {
      like = words;
      rest = `${rest.slice(0, named.index)} ${named[1] ?? ''}, ${rest.slice(end)}`;
    } else if (words && looksLikeTitle(asTyped)) {
      maybeLike = words;
    }
  }
  rest = rest.replace(/["]/g, ' ').replace(/½/g, '.5');
  /** Cut a match out of the sentence and return it. @param {RegExp} re */
  const take = (re) => {
    const m = rest.match(re);
    // A comma where the match was, so the words either side do not read as one phrase.
    if (m) rest = `${rest.slice(0, m.index)} , ${rest.slice(/** @type {number} */ (m.index) + m[0].length)}`;
    return m;
  };
  /** Cut every match out. @param {RegExp} re */
  const takeAll = (re) => { let any = false; while (take(re)) any = true; return any; };

  const options = defaultPickerOptions({ hasServices: hasServices && servicesByDefault });
  options.mediaType = assumeType;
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

  // One streaming service by name ("on Netflix"), before the type: "apple tv"
  // is a service, not a show. findPickerService turns it into TMDB's ids.
  /** @type {string|null} */
  let service = null;
  const bare = Object.values(SERVICES).filter(s => s.bare).map(s => s.said).join('|');
  const serviceSaid = take(SERVICE_ON) ?? take(new RegExp(String.raw`\b(?:${bare})(?![a-z0-9+])`));
  if (serviceSaid) {
    service = serviceKey(serviceSaid[0].trim());
    if (service) matched.push('service');
  }

  // Show formats, before the type: each one also says "a show".
  /** @type {PickerOptions['tvFormat']} */
  let format = 'any';
  if (take(/\bmini[- ]?series\b|\blimited series\b/)) format = 'miniseries';
  else if (take(/\b(?:one|1|a single|single)[- ]season\b/)) format = 'oneSeason';
  else if (take(/\b(?:a few|few|several|multiple|many|lots of) seasons\b|\blong[- ]running\b/)) format = 'multiSeason';

  // Languages, before moods: "k-drama" is Korean and a show, not the Moving chip.
  // "Korean drama" is what most people type for a k-drama.
  const kDrama = /\bk(?:orean)?[- ]?dramas?\b/.test(rest);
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
    options.mediaType = 'movie';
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
  takeAll(/\b(?:under|less than|shorter than|up to|at most|within|no (?:longer|more) than|max(?:imum)?|around|only)\b/);
  // "About" is not cut with them: it is filler either way, and it is what marks a subject (subjectPhrases).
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

  // Moods. "Funny or scary" asks for either, said in so many words; read
  // before the moods are cut out.
  const eitherMood = MOODS_OR.test(rest);
  /** @type {Mood[]} */
  const moods = [];
  for (const [re, found] of MOOD_RULES) {
    if (takeAll(new RegExp(re.source))) for (const m of found) if (!moods.includes(m)) moods.push(m);
  }
  const kept = moods.slice(0, MAX_MOODS);
  if (kept.length) {
    options.genreIds = genreIdsForMoods(kept, options.mediaType);
    // Two or more moods typed together mean all of them: "funny animated" is
    // an animated comedy, not any comedy or any cartoon (tonightPicker.js
    // pickerMoodGroups; the draw falls back to most of them when few fit).
    if (kept.length > 1 && !eitherMood) options.allMoods = true;
    matched.push('moods');
  }

  // What nobody understood. Type words are filler by now: they were read above.
  const left = rest
    .replace(/\b(?:movies?|films?|flicks?|features?|tv|television|shows?|series|sitcoms?|seasons?|episodes?|binge(?:able)?)\b/g, ' ')
    .split(/[^a-z0-9']+/)
    .filter(w => w.length > 1 && !FILLER.has(w));

  return { options, matched, moods: kept, unread: feelGood || left.length > 0, subjects: subjectPhrases(rest, matched.length > 0), like, maybeLike, service };
}

/** Words before "like" that make it a verb ("I'd like", "feel like"), not a comparison. */
const LIKE_AS_VERB = new Set(["i", "i'd", "we", "we'd", "you", "would", "feel", "feels", "felt", "really", "also", "do", "don't", "who", "that"]);

/**
 * Whether words the rules can read in full still look like a title, as they
 * were typed. A capital or quotes say so ("like It", "like 'up'"). In lower
 * case, as people type on a phone, two or more words that do not read as a
 * description: no "a" or "some" in front, and not a plural ("scary movie" is
 * a title, "a scary movie" and "scary movies" are descriptions). One lower-case
 * word is never taken as a title: "like horror" is a genre.
 * @param {string} asTyped
 */
function looksLikeTitle(asTyped) {
  if (/^["']/.test(asTyped) || /^[A-Z]/.test(asTyped)) return true;
  const words = asTyped.split(' ');
  return words.length >= 2 && !/^(?:a|an|some|any|more|other|those|these|that|this|my|our)$/.test(words[0]) && !/[^s]s$/.test(asTyped);
}

/** A title as it is compared: lower case, no punctuation, no leading article. @param {unknown} title */
const plainTitle = (title) => String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(?:the|a|an) /, '');

/**
 * The title someone means by "like …": a movie or show whose name is exactly
 * their words, or whose name before a subtitle is ("lord of the rings").
 * Anything looser would turn stray words into a title. Among those, the kind
 * they asked for when they said one, then the best known. Null when there is
 * none. Rejects when TMDB cannot be reached.
 * @param {string} words
 * @param {'movie'|'tv'|null} [preferType]
 * @param {{ search: (q: string) => Promise<any> }} [client]
 * @returns {Promise<import('./tonightPicker.js').PickerLike|null>}
 */
export async function findPickerTitle(words, preferType = null, client = tmdb) {
  const wanted = plainTitle(words);
  if (!wanted) return null;
  const res = await client.search(words);
  if (!res) throw new Error('Could not search TMDB');
  const named = (res.results ?? [])
    .filter(r => (r?.media_type === 'movie' || r?.media_type === 'tv') && r.id)
    .filter(r => [r.title ?? r.name, String(r.title ?? r.name ?? '').split(/[:\u2013\u2014]| - /)[0]].some(t => plainTitle(t) === wanted));
  const ofKind = preferType ? named.filter(r => r.media_type === preferType) : [];
  const best = (ofKind.length ? ofKind : named).slice().sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))[0];
  if (!best) return null;
  const year = String((best.media_type === 'tv' ? best.first_air_date : best.release_date) ?? '').slice(0, 4);
  return { id: best.id, mediaType: best.media_type, title: best.title ?? best.name, year: /^\d{4}$/.test(year) ? year : null };
}

const TYPE_WORD = /^(?:movies?|films?|flicks?|features?|tv|television|shows?|series|sitcoms?|seasons?|episodes?|binge(?:able)?)$/;
/** Words that introduce a subject. "Like" is not one: "a show like Succession" names a title, not a subject. */
const SUBJECT_LEAD = new Set(['about', 'with', 'involving', 'featuring']);
/** Longest phrase looked up as one subject. */
const SUBJECT_WORDS = 3;

/**
 * The phrases left in a read sentence that may say what it is about. A phrase
 * counts when it follows "about" (or with, involving, featuring), or when the
 * rules read something else in the sentence ("dog movies"). Left-over words
 * with neither are not a request ("what's the weather").
 * @param {string} rest The sentence with every rule's match cut out.
 * @param {boolean} readSomething
 * @returns {string[]}
 */
function subjectPhrases(rest, readSomething) {
  /** @type {Array<{ words: string[], led: boolean, like: boolean }>} */
  const runs = [];
  let run = null;
  let lead = '';
  // "Set in New York" introduces a subject the way "about" does.
  const said = rest.replace(/\b(?:set|takes? place|taking place) (?:in|on|during|at)\b/g, 'about');
  for (const token of said.split(/\s+/)) {
    const word = token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    const breaks = !word || word.length < 2 || FILLER.has(word) || TYPE_WORD.test(word) || SUBJECT_LEAD.has(word);
    if (breaks) {
      // The lead holds through the small words after it ("about the zoo")
      // and ends with the phrase it introduced.
      if (run) lead = '';
      if (SUBJECT_LEAD.has(word) || word === 'like') lead = word;
      run = null;
    } else {
      if (!run) { run = { words: [], led: SUBJECT_LEAD.has(lead), like: lead === 'like' }; runs.push(run); }
      run.words.push(word);
    }
    // Punctuation ends a phrase even without a word between.
    if (/[^a-z0-9'-]$/.test(token)) { run = null; lead = ''; }
  }
  return runs
    .filter(r => !r.like && (r.led || readSomething) && r.words.length <= SUBJECT_WORDS)
    .sort((a, b) => Number(b.led) - Number(a.led))
    .map(r => r.words.join(' '));
}

/**
 * The same phrase with its last word made singular, the way TMDB names most
 * keywords ("zoos" is filed under "zoo"). Null when it already is.
 * @param {string} phrase
 */
function singular(phrase) {
  const one = phrase
    .replace(/ies$/, 'y')
    .replace(/(s|x|z|ch|sh)es$/, '$1')
    .replace(/([^s])s$/, '$1');
  return one !== phrase && one.length > 2 ? one : null;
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
 * (2020 up to three years ago has no era of its own). 1920 to 1989 is the
 * year's decade; earlier is Before 1990.
 * @param {number} year
 * @param {number} thisYear
 */
function eraForYear(year, thisYear) {
  if (year > thisYear) return null;
  if (year >= thisYear - 2) return 'recent';
  if (year >= 2010 && year <= 2019) return '2010s';
  if (year >= 2000 && year <= 2009) return '2000s';
  if (year >= 1990 && year <= 1999) return '1990s';
  if (year >= 1920 && year <= 1989) return `${Math.floor(year / 10) * 10}s`;
  if (year < 1920) return 'classic';
  return null;
}

/**
 * The service a sentence named, as TMDB lists it in the viewer's region:
 * every provider id under that service's name (ad tiers too, so "Netflix"
 * covers "Netflix Standard with Ads"), named as TMDB names the first. Null
 * when TMDB lists no such service there. Rejects when TMDB cannot be reached.
 * @param {string} key A key of SERVICES, from readPickerText's `service`.
 * @param {'movie'|'tv'} mediaType
 * @param {{ region?: string, client?: { getWatchProvidersForRegion: (type: string, region: string) => Promise<any> } }} [ctx]
 * @returns {Promise<import('./tonightPicker.js').PickerService|null>}
 */
export async function findPickerService(key, mediaType, { region = getTmdbRegion(), client = tmdb } = {}) {
  const wanted = SERVICES[key];
  if (!wanted || !region) return null;
  const res = await client.getWatchProvidersForRegion(mediaType === 'tv' ? 'tv' : 'movie', region);
  if (!res) throw new Error('Could not load streaming services from TMDB');
  const found = (res.results ?? [])
    .filter(p => Number.isInteger(p?.provider_id) && wanted.provider.test(providerServiceName(p.provider_name)));
  if (!found.length) return null;
  return pickerService({ name: providerServiceName(found[0].provider_name), ids: found.map(p => p.provider_id) });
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

/** Most keyword searches one sentence may make. Each is a request to TMDB. */
const MAX_SUBJECT_LOOKUPS = 4;

/**
 * Look the left-over phrases up as TMDB keywords. Singular first ("zoo" has
 * the titles; "zoos" has none), then as typed. Never rejects: a phrase TMDB
 * has no keyword for, or a lookup that fails, is no subject.
 * @param {string[]} phrases
 * @param {(name: string) => Promise<number[]>} findKeywordIds
 * @returns {Promise<import('./tonightPicker.js').PickerSubject[]>}
 */
async function subjectsFromPhrases(phrases, findKeywordIds) {
  const subjects = [];
  let lookups = 0;
  for (const phrase of phrases) {
    if (subjects.length >= PICKER_MAX_SUBJECTS) break;
    for (const name of [singular(phrase), phrase]) {
      if (!name || lookups >= MAX_SUBJECT_LOOKUPS) continue;
      lookups += 1;
      const ids = await Promise.resolve().then(() => findKeywordIds(name)).catch(() => []);
      if (Array.isArray(ids) && ids.length) { subjects.push({ name: phrase, ids }); break; }
    }
  }
  return subjects;
}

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
 *   servicesByDefault?: boolean,
 *   previous?: PickerOptions|null,
 *   askModel?: ((instructions: string, prompt: string, fields: PickerTextField[]) => Promise<unknown>) | null,
 *   findKeywordIds?: ((name: string) => Promise<number[]>) | null,
 *   findTitle?: ((words: string, preferType: 'movie'|'tv'|null) => Promise<import('./tonightPicker.js').PickerLike|null>) | null,
 *   findService?: ((key: string, mediaType: 'movie'|'tv') => Promise<import('./tonightPicker.js').PickerService|null>) | null,
 * }} [ctx] `findService` resolves a service named in the sentence ("on Netflix") to TMDB's provider ids; it defaults to
 *   TMDB's provider list for the viewer's region, and null turns it off. A service it cannot find is left out. `findTitle` resolves the title "like …" names; it defaults to the app's title search, and null turns it off. `askModel` resolves the model's reply (JSON string or object). Leave it out where there is no model.
 *   `findKeywordIds` resolves the TMDB keyword ids that name it (keywordGenres.js subjectKeywordIds); it defaults to TMDB's keyword search,
 *   and null turns subjects off.
 * @returns {Promise<PickerTextRequest | null>}
 */
export async function pickerRequestFromText(text, { previous = null, hasServices = false, hasWatchlist = false, servicesByDefault = true, askModel = null, findKeywordIds = subjectKeywordIds, findTitle = findPickerTitle, findService = findPickerService } = {}) {
  const prompt = cleanPickerText(text);
  if (!prompt) return null;
  let read = readPickerText(prompt, { hasServices, hasWatchlist, servicesByDefault, assumeType: previous?.mediaType });
  // "Like Succession". Never rejects: a title that is not found, or a search
  // that fails, leaves the rest of the sentence standing. For words that may
  // or may not be a title ("like Scary Movie"), the sentence is read both
  // ways and the title's reading is used only when the search finds one.
  const cut = read.like ? read
    : read.maybeLike ? readPickerText(prompt, { hasServices, hasWatchlist, servicesByDefault, titleAfterLike: true }) : null;
  if (findTitle && cut?.like) {
    const saidType = cut.matched.includes('type');
    const like = await Promise.resolve().then(() => findTitle(/** @type {string} */ (cut.like), saidType ? cut.options.mediaType : null)).catch(() => null);
    if (like) {
      // No movie or show said: it is the title's kind, and the sentence is
      // read again for that kind (a show's lengths and moods are not a movie's).
      read = !saidType && like.mediaType !== cut.options.mediaType
        ? readPickerText(prompt, { hasServices, hasWatchlist, servicesByDefault, titleAfterLike: true, assumeType: like.mediaType })
        : cut;
      read.options.like = like;
      read.matched.push('like');
    }
  }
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
  if (read.service) {
    const service = findService
      ? pickerService(await Promise.resolve().then(() => findService(/** @type {string} */ (read.service), read.options.mediaType)).catch(() => null))
      : null;
    if (service) read.options.service = service;
    else read.matched = read.matched.filter(m => m !== 'service');
  }
  if (findKeywordIds && read.subjects.length) {
    const subjects = await subjectsFromPhrases(read.subjects, findKeywordIds);
    if (subjects.length) {
      read.options.subjects = subjects;
      read.matched.push('subject');
    }
  }
  // Keep constraints across turns. Movie and TV genres and runtimes differ,
  // so a change of medium starts a fresh set.
  if (previous && read.matched.length && previous.mediaType === read.options.mediaType) {
    const next = read.options;
    read.options = { ...previous };
    const fields = {
      where: ['onlyServices', 'onlyWatchlist'], language: ['language'], format: ['tvFormat'],
      length: ['maxRuntime', 'maxEpisodeRuntime'], era: ['era'], score: ['minScore'],
      kids: ['hideKids'], moods: ['genreIds', 'allMoods'], like: ['like'], subject: ['subjects'], service: ['service'],
    };
    for (const match of read.matched) {
      for (const key of fields[match] ?? []) read.options[key] = next[key];
    }
  }
  return read.matched.length ? { options: read.options, matched: read.matched, usedModel } : null;
}
