import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { callAuthenticatedFunction } from './functions.js';
import { alertWriteError } from './usePremiumAlerts.js';
import { shiftDay } from './peopleFeed.js';
import { readAllPages } from './pagedRead.js';
import { getConfig } from './config.js';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';
import { FOLLOWS_ENABLED } from './features.js';
import { tmdb } from './tmdb.js';

/**
 * The people someone follows (person_alerts), shared by every surface that
 * shows a Follow control: the title panel's cast and director, a person's
 * page, Home's Your people shelf, the Your people page and Settings. One
 * module-level store, so following someone in the panel updates the shelf
 * underneath it without a reload. Shared by web and mobile.
 *
 * Following is Premium. The insert policy calls is_premium(), so a Free
 * account (or a lapsed one) gets `premium_required` back and the caller opens
 * the upgrade sheet. Unfollowing always works.
 *
 * Person ids must come from a TMDB response (the credit or page being shown).
 * Name, headshot and department are a display cache.
 */

/** @typedef {{ tmdb_person_id: number, name: string, profile_path: string | null, known_for: string | null, created_at?: string }} Follow */

let store = /** @type {{ userId: string | null, follows: Follow[], loaded: boolean, failed: boolean, feedVersion: number }} */ ({ userId: null, follows: [], loaded: false, failed: false, feedVersion: 0 });
const subscribers = new Set();
let inflight = /** @type {Promise<void> | null} */ (null);

function setStore(next) {
  store = { ...store, ...next };
  subscribers.forEach(fn => fn(store));
}

/**
 * Everyone a user follows. Paged, because one request stops at 1,000 rows
 * with no error. Names repeat, so the person id (unique per user: the table's
 * key is user_id + tmdb_person_id) breaks ties and pages never overlap.
 * @param {string} userId
 * @returns {Promise<Follow[]>} throws if any page fails
 */
export function readFollows(userId) {
  return readAllPages((from, to) => supabase.from('person_alerts')
    .select('tmdb_person_id, name, profile_path, known_for, created_at')
    .eq('user_id', userId)
    .order('name')
    .order('tmdb_person_id')
    .range(from, to));
}

/**
 * people_feed rows for these people from `since` on. Paged for the same
 * reason: 500 people with a few titles each pass 1,000 rows easily, and the
 * cut was arbitrary because the read had no order. Ordered by the table's
 * primary key (tmdb_person_id, media_type, tmdb_id, season_number).
 * @param {number[]} personIds @param {string} since YYYY-MM-DD
 * @returns {Promise<any[]>} throws if any page fails
 */
export function readPeopleFeed(personIds, since) {
  return readAllPages((from, to) => supabase.from('people_feed').select('*')
    .in('tmdb_person_id', personIds)
    .gte('release_date', since)
    .order('tmdb_person_id')
    .order('media_type')
    .order('tmdb_id')
    .order('season_number')
    .range(from, to));
}

async function load(userId) {
  if (inflight && store.userId === userId) return inflight;
  setStore({ userId, follows: [], loaded: false, failed: false });
  inflight = (async () => {
    try {
      const follows = await readFollows(userId);
      if (store.userId === userId) setStore({ follows, loaded: true, failed: false });
    } catch (e) {
      // The read used to drop its error, so a failed load looked exactly like
      // following nobody. It still shows an empty list (there is nothing to
      // show), but it is logged, flagged, and tried again by the next surface
      // that mounts.
      console.error('[usePeopleFollows] load failed', e);
      if (store.userId === userId) setStore({ follows: [], loaded: true, failed: true });
    }
  })();
  try { await inflight; } finally { inflight = null; }
}
/**
 * The People you follow page (Settings, web and iPhone): one row per person,
 * by name, with what they are known for as TMDB words it ("Acting", "Directing").
 * @param {Follow[]} follows
 * @returns {Array<{ id: number, name: string, profilePath: string | null, knownFor: string | null }>}
 */
export function followingList(follows) {
  return [...(follows ?? [])]
    .filter(f => typeof f?.tmdb_person_id === 'number' && f.name)
    .sort((a, b) => a.name.localeCompare(b.name) || a.tmdb_person_id - b.tmdb_person_id)
    .map(f => ({ id: f.tmdb_person_id, name: f.name, profilePath: f.profile_path ?? null, knownFor: f.known_for ?? null }));
}

/** Photos looked up for follows saved without one, by TMDB person id, for the session. */
const photoCache = new Map();
/** @param {number} id */
const lookupPerson = (id) => tmdb.getPersonDetails(id);
/** At most this many lookups per page view; a long list fills in as it is reopened. */
export const PHOTO_LOOKUPS = 24;

/**
 * People you follow, with a photo for each where TMDB has one. A follow saved
 * before its photo was known (or from a surface that did not have it) is
 * looked up once through the TMDB proxy (/person/{id}, the id the follow row
 * already holds) and remembered for the session. Returns the list with
 * `profilePath` filled in.
 * @param {ReturnType<typeof followingList>} people
 * @param {(id: number) => Promise<any>} [lookup]  test seam
 */
export function useFollowedPhotos(people, lookup = lookupPerson) {
  const [, setVersion] = useState(0);
  const missing = people.filter(p => !p.profilePath && !photoCache.has(p.id)).slice(0, PHOTO_LOOKUPS).map(p => p.id);
  const key = missing.join(',');
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    Promise.all(key.split(',').map(Number).map(async (id) => {
      try {
        const details = await lookup(id);
        photoCache.set(id, typeof details?.profile_path === 'string' ? details.profile_path : null);
      } catch {
        photoCache.set(id, null);
      }
    })).then(() => { if (!cancelled) setVersion(v => v + 1); });
    return () => { cancelled = true; };
  }, [key, lookup]);
  return people.map(p => (p.profilePath || !photoCache.get(p.id) ? p : { ...p, profilePath: photoCache.get(p.id) }));
}

/**
 * Ask the server to fill people_feed for someone just followed, so Your
 * people shows their work straight away. Resolves to the number of titles
 * (and seasons) dated today or later, or null when it could not tell.
 * @param {number} personId
 */
export async function refreshPersonFeed(personId) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const result = await callAuthenticatedFunction('people-feed-refresh', session, { person_id: personId });
    return typeof result?.upcoming === 'number' ? result.upcoming : null;
  } catch {
    return null;
  }
}

/**
 * @param {string | null | undefined} userId
 */
export function usePeopleFollows(userId) {
  const [snapshot, setSnapshot] = useState(store);

  useEffect(() => {
    subscribers.add(setSnapshot);
    return () => { subscribers.delete(setSnapshot); };
  }, []);

  useEffect(() => {
    if (!userId) return;
    if (store.userId !== userId || ((!store.loaded || store.failed) && !inflight)) load(userId);
  }, [userId]);

  const mine = snapshot.userId === userId && !!userId;
  const follows = useMemo(() => (mine ? snapshot.follows : []), [mine, snapshot.follows]);
  const ids = useMemo(() => new Set(follows.map(f => f.tmdb_person_id)), [follows]);

  /**
   * @param {{ id: number, name: string, profile_path?: string | null, known_for_department?: string | null }} person
   * @returns {Promise<{ ok: boolean, error: string | null, upcoming: number | null }>}
   */
  const follow = useCallback(async (person) => {
    if (!userId || !person?.id || !person?.name) return { ok: false, error: 'alert_failed', upcoming: null };
    const row = {
      tmdb_person_id: person.id,
      name: String(person.name).slice(0, 200),
      profile_path: person.profile_path ?? null,
      known_for: person.known_for_department ? String(person.known_for_department).slice(0, 60) : null,
    };
    const { error } = await supabase.from('person_alerts').insert({ user_id: userId, ...row });
    if (error && error.code !== '23505') {
      const reason = alertWriteError(error);
      if (reason !== 'premium_required') reportActionFailure(FAILED_ACTIONS.PERSON_FOLLOW, error);
      return { ok: false, error: reason, upcoming: null };
    }
    if (!error) getConfig().onPersonFollow?.({ tmdb_person_id: person.id });
    if (!store.follows.some(f => f.tmdb_person_id === person.id)) {
      setStore({ follows: [...store.follows, { ...row, created_at: new Date().toISOString() }].sort((a, b) => a.name.localeCompare(b.name)) });
    }
    // people_feed is only read by Your people and its shelves (FOLLOWS_ENABLED).
    // While they are hidden, nothing asks the server to fill it: person
    // alerts are worked out on the device (usePersonAlerts.js).
    const upcoming = FOLLOWS_ENABLED ? await refreshPersonFeed(person.id) : null;
    setStore({ feedVersion: (store.feedVersion ?? 0) + 1 });
    return { ok: true, error: null, upcoming };
  }, [userId]);

  const unfollow = useCallback(async (/** @type {number} */ personId) => {
    if (!userId) return false;
    const { error } = await supabase.from('person_alerts').delete().eq('user_id', userId).eq('tmdb_person_id', personId);
    if (error) { reportActionFailure(FAILED_ACTIONS.PERSON_UNFOLLOW, error); return false; }
    setStore({ follows: store.follows.filter(f => f.tmdb_person_id !== personId) });
    return true;
  }, [userId]);

  return {
    follows,
    loading: !!userId && !(mine && snapshot.loaded),
    failed: mine && snapshot.failed,
    retry: () => { if (userId && !inflight) load(userId); },
    isFollowing: (/** @type {number} */ id) => ids.has(id),
    follow,
    unfollow,
    feedVersion: snapshot.feedVersion ?? 0,
  };
}

/**
 * people_feed rows for the people someone follows, from OUT_NOW_DAYS ago on.
 * Re-reads when the follow list changes or a new follow's feed was refreshed.
 * @param {number[]} personIds
 * @param {{ today: string, version?: number }} opts
 */
export function usePeopleFeed(personIds, { today, version = 0 }) {
  const [state, setState] = useState(/** @type {{ key: string, rows: any[] }} */ ({ key: '', rows: [] }));
  const key = `${[...personIds].sort((a, b) => a - b).join(',')}|${today}|${version}`;
  useEffect(() => {
    if (!personIds.length) return;
    let active = true;
    readPeopleFeed(personIds.slice(0, 500), shiftDay(today, -60)).then(
      rows => { if (active) setState({ key, rows }); },
      (e) => {
        // A failed page shows no feed rather than part of one.
        console.error('[usePeopleFeed] load failed', e);
        if (active) setState({ key, rows: [] });
      },
    );
    return () => { active = false; };
    // personIds is captured through key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!personIds.length) return { rows: [], loading: false };
  return { rows: state.key === key ? state.rows : [], loading: state.key !== key };
}
