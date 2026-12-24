/**
 * Person alerts on the device: the one store both apps read, and the run that
 * fills it when the app opens. The rules are personAlerts.js.
 *
 * Cost on the server: a Free account does nothing at all. A Premium account,
 * once a day, reads its own person_alerts rows (one small read, the same one
 * the person page makes) and asks the TMDB proxy for at most PEOPLE_PER_RUN
 * people's credits, the same request the person page makes. Nothing is
 * written to the database. useNotifications merges these rows into the feed.
 *
 * Storage is passed in by each app (web localStorage, iPhone AsyncStorage):
 * `read(key)` and `write(key, value)` may be sync or async.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { PERSON_ALERTS_ENABLED } from './features.js';
import { localDateStr } from './date.js';
import { tmdb } from './tmdb.js';
import { readFollows } from './usePeopleFollows.js';
import {
  applyPersonAlertsRun, emptyPersonAlertsState, markPersonAlertsRead, parsePersonAlertsState,
  peopleDueToday, personAlertsKey,
} from './personAlerts.js';

/** @typedef {{ read: (key: string) => (string | null | Promise<string | null>), write: (key: string, value: string) => (unknown) }} PersonAlertsStorage */
/** @typedef {import('./personAlerts.js').PersonAlertsState} PersonAlertsState */

const CONCURRENCY = 4;

let store = /** @type {{ userId: string | null, state: PersonAlertsState, storage: PersonAlertsStorage | null }} */ ({
  userId: null, state: emptyPersonAlertsState(), storage: null,
});
const listeners = new Set();
/** @type {Map<string, Promise<void>>} */
const loading = new Map();
/** @type {Set<string>} account + day already run in this app session */
const ran = new Set();

function setStore(next) {
  store = { ...store, ...next };
  listeners.forEach(fn => fn());
}
function subscribe(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

async function save(userId, state) {
  if (store.userId === userId) setStore({ state });
  try { await store.storage?.write(personAlertsKey(userId), JSON.stringify(state)); } catch { /* the next run starts from what is in memory */ }
}

/** @param {string} userId @param {PersonAlertsStorage} storage */
function load(userId, storage) {
  if (store.userId === userId && store.storage) return loading.get(userId) ?? Promise.resolve();
  setStore({ userId, state: emptyPersonAlertsState(), storage });
  const p = (async () => {
    let text = null;
    try { text = await storage.read(personAlertsKey(userId)); } catch { /* treated as nothing stored */ }
    if (store.userId === userId) setStore({ state: parsePersonAlertsState(text) });
  })();
  loading.set(userId, p);
  return p.finally(() => loading.delete(userId));
}

/**
 * One run for one account: the people due today, their credits, the new
 * alerts. Exported for tests; the apps use usePersonAlertsRunner.
 * @param {{ userId: string, today?: string, now?: () => Date, fetchFollows?: (userId: string) => Promise<Array<{ tmdb_person_id: number, name: string }>>, fetchCredits?: (personId: number) => Promise<any> }} args
 */
export async function runPersonAlerts({ userId, today = localDateStr(), now = () => new Date(), fetchFollows = readFollows, fetchCredits = (id) => tmdb.getPersonCredits(id) }) {
  if (store.userId !== userId) return;
  if (store.state.lastRun === today) return;
  let follows;
  try { follows = await fetchFollows(userId); } catch { return; }
  if (store.userId !== userId) return;
  const due = peopleDueToday(follows, store.state, today);
  const names = new Map(follows.map(f => [f.tmdb_person_id, f.name]));
  /** @type {Array<{ person: { id: number, name: string }, credits: any }>} */
  const results = [];
  for (let i = 0; i < due.length; i += CONCURRENCY) {
    const batch = due.slice(i, i + CONCURRENCY);
    const bodies = await Promise.all(batch.map(id => fetchCredits(id).catch(() => null)));
    batch.forEach((id, j) => {
      // A failed look is skipped, so that person stays first in line tomorrow.
      if (bodies[j] && (Array.isArray(bodies[j].cast) || Array.isArray(bodies[j].crew))) {
        results.push({ person: { id, name: names.get(id) ?? '' }, credits: bodies[j] });
      }
    });
  }
  if (store.userId !== userId) return;
  const next = applyPersonAlertsRun(store.state, {
    today, nowIso: now().toISOString(), followIds: follows.map(f => f.tmdb_person_id), results,
  });
  await save(userId, next);
}

/**
 * Mount once per app (web App.jsx, iPhone root layout). Loads this account's
 * stored alerts and, for Premium, runs the day's check when the app opens.
 * @param {{ userId: string | null | undefined, premium: boolean | null | undefined, storage: PersonAlertsStorage }} args
 */
export function usePersonAlertsRunner({ userId, premium, storage }) {
  useEffect(() => {
    if (!PERSON_ALERTS_ENABLED || !userId) return;
    let active = true;
    load(userId, storage).then(() => {
      const key = `${userId}:${localDateStr()}`;
      if (!active || premium !== true || ran.has(key)) return;
      ran.add(key);
      void runPersonAlerts({ userId });
    });
    return () => { active = false; };
  }, [userId, premium, storage]);
}

/**
 * This account's device alerts, newest first, for the notifications feed.
 * @param {string | null | undefined} userId
 * @returns {import('./personAlerts.js').PersonAlertRow[]}
 */
export function usePersonAlertRows(userId) {
  const snapshot = useSyncExternalStore(subscribe, () => store, () => store);
  if (!PERSON_ALERTS_ENABLED || !userId || snapshot.userId !== userId) return EMPTY;
  return snapshot.state.alerts;
}
const EMPTY = Object.freeze([]);

/**
 * Mark device alerts read: one id, or every one.
 * @param {string | null | undefined} userId @param {string} [id]
 */
export async function markPersonAlertRead(userId, id) {
  if (!userId || store.userId !== userId) return;
  const next = markPersonAlertsRead(store.state, new Date().toISOString(), id);
  if (next !== store.state) await save(userId, next);
}

/** Test seam: forget everything in memory. */
export function _resetPersonAlertsStore() {
  store = { userId: null, state: emptyPersonAlertsState(), storage: null };
  loading.clear();
  ran.clear();
  listeners.forEach(fn => fn());
}

/** Test seam: load an account as the runner would. @param {string} userId @param {PersonAlertsStorage} storage */
export const _loadPersonAlerts = load;
