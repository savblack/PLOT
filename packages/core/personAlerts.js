/**
 * Person alerts, worked out on the device (since 23 Dec 2026). Pure rules:
 * which of a followed person's credits count, what is new since the last look,
 * which people to look at today, and the alert rows that come out. Shared by
 * web and iPhone; the hook that runs them is usePersonAlerts.js.
 *
 * Why on the device: the daily server job (premium-alerts-people) called TMDB
 * for every followed person every day and is paused (docs/ops/pivot-cut-flags.md).
 * Here each signed-in Premium account looks at its own follows when the app
 * opens, at most once a day and at most PEOPLE_PER_RUN people a day, through
 * the same TMDB proxy the person page already uses. Nothing is written to the
 * database: what was seen and the alerts themselves live on the device, keyed
 * by account (personAlertsKey).
 *
 * Which credits count mirrors supabase/functions/_shared/premiumAlerts.js
 * creditRole (films billed in the top 12 or directed; series someone is a
 * regular in, created, or that are new; never playing yourself, talk, news or
 * reality). apps/web/tests/unit/peopleRules.test.js keeps the two in step.
 *
 * What is new:
 * - The first look at a person only remembers their credits. It never alerts.
 * - A credit not seen before that is dated ahead, or not dated yet, is
 *   "announced".
 * - A credit released in the last OUT_DAYS days is "out", if it was not seen
 *   before or was last seen as announced (so an announced film alerts again on
 *   release, once).
 * - Anything older is never news: a credit TMDB backfills for an old film says
 *   nothing.
 * New seasons of an existing show are not caught: that needs a call per show,
 * which is what made the server job expensive.
 */
import { isAppearance } from './peopleFeed.js';

export const PEOPLE_PER_RUN = 20;
export const OUT_DAYS = 30;
export const KEEP_ALERT_DAYS = 60;
export const MAX_ALERTS = 60;
export const MAX_SEEN_PER_PERSON = 300;
// Same numbers as premiumAlerts.js.
export const MAX_CAST_ORDER = 12;
export const REGULAR_MIN_EPISODES = 3;
const NEW_SERIES_DAYS = 120;

/** The notification type for an alert made on the device. */
export const PERSON_WORK_TYPE = 'person_work';
/** Ids of device alerts start with this, so a mark-read never reaches the server. */
export const PERSON_ALERT_ID_PREFIX = 'pa:';

/** Storage key for one account's state. @param {string} userId */
export const personAlertsKey = (userId) => `plot:person-alerts:v1:${userId}`;

/** @param {unknown} value @returns {string | null} */
function dateOnly(value) {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** b - a in whole days. @param {string} a @param {string} b */
function dayDiff(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/**
 * The part a person plays in a credit worth an alert, or null. Mirrors
 * creditRole in supabase/functions/_shared/premiumAlerts.js.
 * @param {any} credit @param {'cast' | 'crew'} list @param {string} today
 * @returns {'cast' | 'director' | 'creator' | null}
 */
export function alertRole(credit, list, today) {
  if (!credit || typeof credit.id !== 'number') return null;
  if (credit.media_type !== 'movie' && credit.media_type !== 'tv') return null;
  if (isAppearance(credit)) return null;
  if (list === 'cast') {
    if (credit.media_type === 'movie') {
      return typeof credit.order === 'number' && credit.order > MAX_CAST_ORDER ? null : 'cast';
    }
    const episodes = typeof credit.episode_count === 'number' ? credit.episode_count : 0;
    const first = dateOnly(credit.first_air_date);
    const isNew = !first || dayDiff(first, today) <= NEW_SERIES_DAYS;
    return episodes >= REGULAR_MIN_EPISODES || isNew ? 'cast' : null;
  }
  if (credit.media_type === 'movie' && credit.job === 'Director') return 'director';
  if (credit.media_type === 'tv' && credit.job === 'Creator') return 'creator';
  return null;
}

const ROLE_RANK = { director: 0, creator: 1, cast: 2 };

/**
 * @typedef {object} PersonCredit
 * @property {string} key       m123 or t456
 * @property {number} tmdbId
 * @property {'movie' | 'tv'} mediaType
 * @property {string} title
 * @property {string | null} posterPath
 * @property {'cast' | 'director' | 'creator'} role
 * @property {string | null} date
 * @property {'u' | 'o' | 'x'} stage  upcoming (dated ahead or undated), out recently, older
 */

/**
 * A person's credits that count, one per title (a director who also acts is
 * the director), each with its stage today.
 * @param {any} credits /person/{id}/combined_credits body
 * @param {string} today YYYY-MM-DD
 * @returns {PersonCredit[]}
 */
export function personCredits(credits, today) {
  /** @type {Map<string, PersonCredit>} */
  const byKey = new Map();
  for (const [list, entries] of /** @type {const} */ ([['cast', credits?.cast], ['crew', credits?.crew]])) {
    for (const credit of entries ?? []) {
      const role = alertRole(credit, list, today);
      if (!role) continue;
      const title = credit.title ?? credit.name;
      if (typeof title !== 'string' || !title) continue;
      const key = `${credit.media_type === 'movie' ? 'm' : 't'}${credit.id}`;
      const existing = byKey.get(key);
      if (existing && ROLE_RANK[existing.role] <= ROLE_RANK[role]) continue;
      const date = dateOnly(credit.media_type === 'movie' ? credit.release_date : credit.first_air_date);
      const stage = !date || date > today ? 'u' : dayDiff(date, today) <= OUT_DAYS ? 'o' : 'x';
      byKey.set(key, {
        key, tmdbId: credit.id, mediaType: credit.media_type, title,
        posterPath: typeof credit.poster_path === 'string' ? credit.poster_path : null,
        role, date, stage,
      });
    }
  }
  return [...byKey.values()];
}

/**
 * Compare a person's credits with what was seen last time.
 * Older credits are not remembered: they can never alert, and leaving them out
 * keeps the stored state small.
 * @param {Record<string, 'u' | 'o'> | undefined} seen undefined on the first look
 * @param {any} credits combined_credits body
 * @param {string} today
 * @returns {{ seen: Record<string, 'u' | 'o'>, fresh: Array<PersonCredit & { kind: 'announced' | 'out' }> }}
 */
export function diffPersonCredits(seen, credits, today) {
  const current = personCredits(credits, today);
  /** @type {Array<PersonCredit & { kind: 'announced' | 'out' }>} */
  const fresh = [];
  /** @type {Record<string, 'u' | 'o'>} */
  const next = {};
  // A title that drops out of TMDB's list for a day and comes back is not new:
  // keep what was upcoming even when this response leaves it out.
  for (const [key, stage] of Object.entries(seen ?? {})) if (stage === 'u') next[key] = 'u';
  for (const c of current) {
    if (c.stage === 'x') { delete next[c.key]; continue; }
    next[c.key] = c.stage;
    if (!seen) continue;
    const before = seen[c.key];
    if (c.stage === 'u' && !before) fresh.push({ ...c, kind: 'announced' });
    if (c.stage === 'o' && before !== 'o') fresh.push({ ...c, kind: 'out' });
  }
  const keys = Object.keys(next);
  if (keys.length > MAX_SEEN_PER_PERSON) for (const key of keys.slice(0, keys.length - MAX_SEEN_PER_PERSON)) delete next[key];
  return { seen: next, fresh };
}

/**
 * @typedef {object} PersonAlertRow  shaped like a notifications row (notificationGroups.js)
 * @property {string} id
 * @property {'person_work'} type
 * @property {string} created_at
 * @property {string | null} read_at
 * @property {number} tmdb_id
 * @property {'movie' | 'tv'} media_type
 * @property {string} media_title
 * @property {string | null} media_poster_path
 * @property {string | null} air_date
 * @property {number} person_tmdb_id
 * @property {string} person_name
 * @property {'cast' | 'director' | 'creator'} person_role
 * @property {'announced' | 'out'} release_kind
 */

/**
 * @param {{ id: number, name: string }} person
 * @param {PersonCredit & { kind: 'announced' | 'out' }} credit
 * @param {string} nowIso
 * @returns {PersonAlertRow}
 */
export function personAlertRow(person, credit, nowIso) {
  return {
    id: `${PERSON_ALERT_ID_PREFIX}${person.id}:${credit.key}:${credit.kind}`,
    type: PERSON_WORK_TYPE,
    created_at: nowIso,
    read_at: null,
    tmdb_id: credit.tmdbId,
    media_type: credit.mediaType,
    media_title: credit.title,
    media_poster_path: credit.posterPath,
    air_date: credit.date,
    person_tmdb_id: person.id,
    person_name: person.name,
    person_role: credit.role,
    release_kind: credit.kind,
  };
}

/**
 * @typedef {object} PersonAlertsState
 * @property {1} v
 * @property {string | null} lastRun  YYYY-MM-DD of the last run
 * @property {Record<string, { seen: Record<string, 'u' | 'o'>, checked: string }>} people  by TMDB person id
 * @property {PersonAlertRow[]} alerts newest first
 */

/** @returns {PersonAlertsState} */
export function emptyPersonAlertsState() {
  return { v: 1, lastRun: null, people: {}, alerts: [] };
}

/** Stored text → state; anything unreadable starts again. @param {string | null | undefined} text */
export function parsePersonAlertsState(text) {
  try {
    const raw = text ? JSON.parse(text) : null;
    if (!raw || raw.v !== 1 || typeof raw.people !== 'object' || !Array.isArray(raw.alerts)) return emptyPersonAlertsState();
    return {
      v: 1,
      lastRun: typeof raw.lastRun === 'string' ? raw.lastRun : null,
      people: raw.people ?? {},
      alerts: raw.alerts.filter((/** @type {any} */ a) => a && typeof a.id === 'string' && a.type === PERSON_WORK_TYPE),
    };
  } catch {
    return emptyPersonAlertsState();
  }
}

/**
 * Who to look at today: nobody if this account already ran today; otherwise
 * people never looked at first, then the longest since their last look, up to
 * `cap`. A long follow list is spread over the following days.
 * @param {Array<{ tmdb_person_id: number }>} follows
 * @param {PersonAlertsState} state
 * @param {string} today
 * @param {number} [cap]
 * @returns {number[]}
 */
export function peopleDueToday(follows, state, today, cap = PEOPLE_PER_RUN) {
  if (state.lastRun === today) return [];
  return (follows ?? [])
    .map(f => f.tmdb_person_id)
    .filter(id => typeof id === 'number' && state.people[id]?.checked !== today)
    .sort((a, b) => (state.people[a]?.checked ?? '').localeCompare(state.people[b]?.checked ?? '') || a - b)
    .slice(0, cap);
}

/**
 * Fold one run's results into the state: new seen sets, new alerts first,
 * people no longer followed dropped, old alerts let go.
 * @param {PersonAlertsState} state
 * @param {{ today: string, nowIso: string, followIds: number[], results: Array<{ person: { id: number, name: string }, credits: any }> }} run
 * @returns {PersonAlertsState}
 */
export function applyPersonAlertsRun(state, { today, nowIso, followIds, results }) {
  const following = new Set(followIds);
  /** @type {PersonAlertsState['people']} */
  const people = {};
  for (const [id, entry] of Object.entries(state.people)) if (following.has(Number(id))) people[id] = entry;
  /** @type {PersonAlertRow[]} */
  const added = [];
  const have = new Set(state.alerts.map(a => a.id));
  for (const { person, credits } of results) {
    const { seen, fresh } = diffPersonCredits(people[person.id]?.seen, credits, today);
    people[person.id] = { seen, checked: today };
    for (const credit of fresh) {
      const row = personAlertRow(person, credit, nowIso);
      if (!have.has(row.id)) { have.add(row.id); added.push(row); }
    }
  }
  const oldest = Date.parse(nowIso) - KEEP_ALERT_DAYS * 86400000;
  const alerts = [...added, ...state.alerts]
    .filter(a => following.has(a.person_tmdb_id) && Date.parse(a.created_at) >= oldest)
    .slice(0, MAX_ALERTS);
  return { v: 1, lastRun: today, people, alerts };
}

/** Mark device alerts read: one id, or all when id is omitted. @param {PersonAlertsState} state @param {string} nowIso @param {string} [id] */
export function markPersonAlertsRead(state, nowIso, id) {
  let changed = false;
  const alerts = state.alerts.map(a => {
    if (a.read_at || (id && a.id !== id)) return a;
    changed = true;
    return { ...a, read_at: nowIso };
  });
  return changed ? { ...state, alerts } : state;
}

/** @param {string} id */
export const isPersonAlertId = (id) => typeof id === 'string' && id.startsWith(PERSON_ALERT_ID_PREFIX);
