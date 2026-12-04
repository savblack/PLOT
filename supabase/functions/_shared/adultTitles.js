// Adult-content filtering for title pages and sitemaps.
//
// A title is flagged from DATA, never from words in its title (title words
// wrongly caught "Zack and Miri Make a Porno", "Naked", "Naked and Afraid"):
//   1. TMDB `adult === true`.
//   2. An explicit-adult TMDB keyword (ADULT_KEYWORDS below), unless the title
//      is on the allow list.
//   3. The deny list: titles a human (or the 4 Dec 2026 TMDB review) judged adult.
//   4. The review list: unsure titles, hidden until Savannah hand-checks them.
//
// A flagged title still renders 200 for anyone with the URL, but gets
// `<meta name="robots" content="noindex,follow">` and `X-Robots-Tag: noindex, follow`,
// and is left out of the sitemap.
//
// ── Override lists (Savannah's hand-check decisions live here) ───────────
// Keys are "movie:<tmdb_id>" or "tv:<tmdb_id>". Add a short comment: title, why,
// date, who decided. Precedence: tmdb adult=true > allow > deny/review > keyword.
//   ADULT_ALLOW   mainstream title the keyword rule catches. Indexable.
//   ADULT_DENY    adult/explicit. Hidden.
//   ADULT_REVIEW  unsure. Hidden until Savannah decides (move it to allow or deny).
const e = (list) => list.map((row) => row[0]);

const ADULT_ALLOW_ENTRIES = [
  ['movie:10358', 'Zack and Miri Make a Porno (2008) — mainstream comedy; Savannah confirmed indexable 2026-12-04'],
  ['movie:115189', 'Louis Theroux: Twilight of the Porn Stars (2012) — mainstream BBC documentary; Savannah confirmed indexable 2026-12-04'],
  ['movie:258216', "Nymphomaniac: Vol. I (2013) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:19307', "Carry On Camping (1969) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:17276', "Carry On Up the Jungle (1970) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:24571', "Carry On Matron (1972) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:26327', "Carry On Dick (1974) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:35018', "Irezumi (1966) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:319314', "Imprint (2006) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:46261', "Fairy Tail (2009) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:433422', "Fairy Tail: Dragon Cry (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:135531', "Fairy Tail: Phoenix Priestess (2012) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:60808', "No Game No Life (2014) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:357786', "Kizumonogatari Part 1: Tekketsu (2016) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:362585', "Kizumonogatari Part 3: Reiketsu (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['movie:362584', "Kizumonogatari Part 2: Nekketsu (2016) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:45860', "Lupin the Third: The Woman Called Fujiko Mine (2012) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:154524', "Urusei Yatsura (2022) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:94664', "Mushoku Tensei: Jobless Reincarnation (2021) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:46374', "Katanagatari (2010) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:37527', "Chobits (2002) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:46004', "Date A Live (2013) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:64671', "The Asterisk War (2015) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:46025', "Infinite Stratos (2011) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:60730', "Haganai: I Don't Have Many Friends (2011) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:45858', "Medaka Box (2012) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:43004', "Tenchi Muyo! (1992) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:12634', "Blue Seed (1994) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:97421', "Dirty Pair Flash (1994) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:8863', "VanDread (2000) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:52896', "Valvrave the Liberator (2013) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:70636', "Clockwork Planet (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:61440', "Strike the Blood (2013) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:67154', "Chivalry of a Failed Knight (2015) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:63576', "Fate/kaleid liner Prisma Illya (2013) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:66109', "Hundred (2016) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:69292', "Scum's Wish (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:98986', "Uzaki-chan Wants to Hang Out! (2020) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:93019', "ORESUKI Are you the only one who loves me? (2019) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:69284', "Fuuka (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:63323', "SHIMONETA: A Boring World Where the Concept of Dirty Jokes Doesn't Exist (2015) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:156898', "BASTARD‼ -Heavy Metal, Dark Fantasy- (2022) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:123528', "Skeleton Knight in Another World (2022) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:120155', "The Greatest Demon Lord Is Reborn as a Typical Nobody (2022) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:206324', "Chillin' in My 30s After Getting Fired From the Demon King's Army (2023) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:107001', "The Idaten Deities Know Only Peace (2021) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:200750', "The Legendary Hero Is Dead! (2023) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:139512', "Trapped in a Dating Sim: The World of Otome Games Is Tough for Mobs (2022) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:65948', "And You Thought There Is Never a Girl Online? (2016) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:114198', "Full Dive: This Ultimate Next-Gen Full Dive RPG Is Even Shittier Than Real Life! (2021) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:100567', "Combatants Will Be Dispatched! (2021) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:72296', "My First Girlfriend Is a Gal (2017) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:223564', "The 100 Girlfriends Who Really, Really, Really, Really, REALLY Love You (2023) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:70718', "Himegoto (2014) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:62484', "Punch Line (2015) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
  ['tv:69217', "The Comic Artist and His Assistants (2014) — mainstream; has a TMDB softcore/pink film/ecchi tag. 2026-12-04 TMDB review"],
];

const ADULT_DENY_ENTRIES = [
  ['tv:118588', "Seduced by My Best Friend (2021) — adult; Savannah hand-check 2026-12-04"],
  ['movie:48624', "Urotsukidōji: Legend of the Overfiend (1989) — adult; Savannah hand-check 2026-12-04"],
  ['movie:55892', "Mezzo Forte (2000) — adult; Savannah hand-check 2026-12-04"],
  ['movie:64847', "Belladonna of Sadness (1973) — adult; Savannah hand-check 2026-12-04"],
  ['tv:113360', "Jimihen!! Jimiko o Kae Chau Jun Isei Kouyuu (2021) — adult; Savannah hand-check 2026-12-04"],
  ['tv:88090', "Araiya-san! Ore to Aitsu ga Onnayu de!? (2019) — adult; Savannah hand-check 2026-12-04"],
  ['tv:90388', "Fire in His Fingertips (2019) — adult; Savannah hand-check 2026-12-04"],
  ['tv:236338', "Gushing Over Magical Girls (2024) — adult; Savannah hand-check 2026-12-04"],
  ['movie:55580', "P.O. Box Tinto Brass (1995) — adult; Savannah hand-check 2026-12-04"],
  ['movie:24402', "Emmanuelle (1974) — adult; Savannah hand-check 2026-12-04"],
  ['movie:9453', "Caligula (1979) — adult; Savannah hand-check 2026-12-04"],
  ['movie:13019', "Young People Fucking (2007) — adult; Savannah hand-check 2026-12-04"],
  ['movie:976912', "Graphic Desires (2023) — adult; Savannah hand-check 2026-12-04"],
  ['movie:175168', "Lust of the Dead (2012) — adult; Savannah hand-check 2026-12-04"],
  ['movie:264980', "Loves of a French Pussycat (1972) — adult; Savannah hand-check 2026-12-04"],
  ['movie:288987', "That Malicious Age (1975) — adult; Savannah hand-check 2026-12-04"],
  ['movie:414770', "Antiporno (2017) — adult; Savannah hand-check 2026-12-04"],
  ['movie:441168', "From Straight A's to XXX (2017) — adult; Savannah hand-check 2026-12-04"],
  ['movie:427719', "X-Rated 2: The Greatest Adult Stars of All Time (2016) — adult; Savannah hand-check 2026-12-04"],
  ['movie:318256', "Hot Girls Wanted (2015) — adult; Savannah hand-check 2026-12-04"],
  ['tv:100444', "Adult Material (2020) — adult; Savannah hand-check 2026-12-04"],
  ['movie:178862', "Aroused (2013) — adult; Savannah hand-check 2026-12-04"],
  ['movie:15276', "Barely Legal (2003) — adult; Savannah hand-check 2026-12-04"],
  ['movie:77805', "Lovelace (2013) — adult; Savannah hand-check 2026-12-04"],
  ['tv:95897', "Overflow (2020) — adult/explicit; TMDB review 2026-12-04"],
  ['tv:81044', "What She Fell on Was the Tip of My Dick (2018) — adult/explicit; TMDB review 2026-12-04"],
  ['tv:207840', "Harem Camp! (2022) — adult/explicit; TMDB review 2026-12-04"],
  ['tv:53347', "The \"Hentai\" Prince and the Stony Cat (2013) — adult/explicit; TMDB review 2026-12-04"],
  ['tv:283938', "Even the Student Council Has Its Holes! (2026) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:204342', "HK: Forbidden Super Hero (2013) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:233651', "Sex Rider: Wet Highway (1971) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:62852', "Zero Woman: Red Handcuffs (1974) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:44980', "Zero Woman 2 (1995) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:20850', "Ilsa: She Wolf of the SS (1975) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:655355', "Dirty Sexy Saint (2019) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:134764', "Due West: Our Sex Journey (2012) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:15802', "Tokyo Decadence (1992) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:292777', "Flower & Snake: Zero (2014) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:85398', "A Thousand and One Nights (1969) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:79871', "Crazy Love (1993) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:53932', "The Ages of Lulu (1990) — adult/explicit; TMDB review 2026-12-04"],
  ['movie:12228', "Inside Deep Throat (2005) — adult/explicit; TMDB review 2026-12-04"],
  ['tv:99071', "Redo of Healer (2021) — adult/explicit; TMDB review 2026-12-04"],
];

const ADULT_REVIEW_ENTRIES = [
  ['movie:20567', "Sex and Fury (1973) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:42497', "Pink Narcissus (1971) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:1378', "Shortbus (2006) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:597594', "Circus of Books (2019) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:17731', "The Fluffer (2001) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:499191', "Call Boy (2018) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:715756', "Dangerous Drugs of Sex (2020) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:30888', "The Coming of Sin (1978) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:54396', "The Cheerleaders (1973) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['movie:80662', "Guilty of Romance (2011) — unsure; hidden until Savannah checks, 2026-12-04"],
  ['tv:42671', "Elfen Lied (2004) — unsure; hidden until Savannah checks, 2026-12-04"],
];

export const ADULT_TITLE_ALLOW = new Set(e(ADULT_ALLOW_ENTRIES));
export const ADULT_TITLE_DENYLIST = new Set([...e(ADULT_DENY_ENTRIES), ...e(ADULT_REVIEW_ENTRIES)]);
export const ADULT_TITLE_REVIEW = new Set(e(ADULT_REVIEW_ENTRIES));

// ── Explicit-adult TMDB keywords ─────────────────────────────────────────
// Exact, lower-case TMDB keyword names. Deliberately narrow: "erotic thriller",
// "pornography", "prostitute", "bdsm" etc. tag many mainstream films and are NOT here.
/** @type {string[]} */
export const ADULT_KEYWORDS = [
  'hentai',
  'animated porn',
  'softcore',
  'pink film',
  'ecchi',
];

const KEYWORD_SET = new Set(ADULT_KEYWORDS);

/**
 * TMDB keyword names from a details response (movie: keywords.keywords, tv: keywords.results).
 * @param {any} data
 * @returns {string[]}
 */
export function tmdbKeywordNames(data) {
  const list = data?.keywords?.keywords || data?.keywords?.results || [];
  return list.map((k) => String(k?.name || '').toLowerCase());
}

/**
 * Returns why a title is treated as adult content, or null.
 *
 * @param {{ type: string, id: number, adult?: boolean, keywords?: string[] }} info
 * @returns {'tmdb_adult' | 'denylist' | 'review' | 'tmdb_keyword' | null}
 */
export function adultTitleReason({ type, id, adult, keywords }) {
  if (adult === true) return 'tmdb_adult';
  const key = `${type}:${id}`;
  if (ADULT_TITLE_ALLOW.has(key)) return null;
  if (ADULT_TITLE_REVIEW.has(key)) return 'review';
  if (ADULT_TITLE_DENYLIST.has(key)) return 'denylist';
  if (keywords && keywords.some((k) => KEYWORD_SET.has(k))) return 'tmdb_keyword';
  return null;
}
