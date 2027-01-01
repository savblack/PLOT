/* The last copy of a person's library, kept on their own device.
 *
 * Every open of the app used to start from nothing: the watchlist, what they
 * are watching, their history and their lists were each fetched before a
 * screen that shows them could draw. With a copy on the device the screen
 * draws from that at once, and the same fetch runs behind it and replaces
 * what is showing when it lands (Savannah, 1 Jan 2027).
 *
 * The rules a caller can rely on:
 *
 * - A snapshot belongs to one account. It is stored and read under that
 *   account's id, so one person never sees another's rows.
 * - It is only ever a first paint. The hook that reads one still loads from
 *   the server straight away, exactly as it did before there was a copy.
 * - Signing out removes every snapshot (clearSnapshots). Each app calls it
 *   where it learns the session is gone.
 * - Reading is synchronous, because a hook needs its answer on its first
 *   render. Web's storage (localStorage) is synchronous and is read on
 *   demand. The iPhone's (AsyncStorage) is not, so that app calls
 *   hydrateSnapshots() once at start-up, before any screen draws.
 * - Nothing is kept when the app gives core no storage (tests, the import
 *   worker): every read is then null and every write a no-op.
 * - A copy too big to store, or one storage refuses, is dropped, never kept
 *   half-written or out of date.
 *
 * What goes in is what the server returned to this account's own session:
 * list rows, history rows, settings. Private notes are deliberately not
 * snapshotted (usePrivateNotes.js).
 */
import { getConfig } from './config.js';

const PREFIX = 'plot-snapshot:';
/** Bump when the shape of any stored value changes: older copies are ignored. */
const VERSION = 1;
/** A copy older than this is not shown: it is more likely wrong than useful. */
export const SNAPSHOT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Largest serialised copy that is stored. Browser storage holds about 5 MB for the whole site. */
export const SNAPSHOT_MAX_CHARS = 1_500_000;
/** Writes are gathered for this long, so an import ticking along saves once, not per row. */
export const SNAPSHOT_WRITE_DELAY_MS = 400;

/** `${userId}:${name}` -> the value, or null once storage has said there is none. */
const memory = new Map();
/** Values waiting to be stored. */
const pending = new Map();
/** @type {ReturnType<typeof setTimeout> | null} */
let writeTimer = null;

const keyOf = (userId, name) => `${userId}:${name}`;
const storage = () => getConfig().snapshotStorage ?? null;
const isThenable = (value) => !!value && typeof value.then === 'function';
const quiet = (value) => { if (isThenable(value)) value.then(undefined, () => {}); };

function decode(raw, now = Date.now()) {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.v !== VERSION || typeof parsed.at !== 'number') return null;
    if (now - parsed.at > SNAPSHOT_MAX_AGE_MS || parsed.at > now + 60_000) return null;
    return parsed.value ?? null;
  } catch {
    return null;
  }
}

/**
 * The copy to draw from on a first render, or null when there is none.
 * Never mutate what this returns: the same object is handed to every reader.
 * @param {string | null | undefined} userId
 * @param {string} name
 * @returns {any}
 */
export function readSnapshot(userId, name) {
  if (!userId) return null;
  const key = keyOf(userId, name);
  if (memory.has(key)) return memory.get(key);
  const store = storage();
  if (!store) return null;
  let raw;
  try { raw = store.getItem(PREFIX + key); } catch { return null; }
  // Asynchronous storage that was not hydrated: no copy yet, and do not
  // remember that, so hydrateSnapshots() can still fill it in.
  if (isThenable(raw)) { quiet(raw); return null; }
  const value = decode(raw);
  memory.set(key, value);
  return value;
}

function flushWrites() {
  writeTimer = null;
  const store = storage();
  const batch = [...pending];
  pending.clear();
  if (!store) return;
  for (const [key, value] of batch) {
    const drop = () => { try { quiet(store.removeItem(PREFIX + key)); } catch { /* nothing to remove */ } };
    let raw;
    try { raw = JSON.stringify({ v: VERSION, at: Date.now(), value }); } catch { drop(); continue; }
    if (raw.length > SNAPSHOT_MAX_CHARS) { drop(); continue; }
    try {
      const result = store.setItem(PREFIX + key, raw);
      if (result === false) drop();
      else if (isThenable(result)) result.then((ok) => { if (ok === false) drop(); }, drop);
    } catch {
      drop(); // storage is full: an old copy must not outlive a newer truth
    }
  }
}

/**
 * Keep this as the account's latest copy. Readers in this session get it at
 * once; it reaches storage a moment later.
 * @param {string | null | undefined} userId
 * @param {string} name
 * @param {any} value  JSON-serialisable.
 */
export function writeSnapshot(userId, name, value) {
  if (!userId || !storage()) return;
  const key = keyOf(userId, name);
  memory.set(key, value);
  pending.set(key, value);
  if (writeTimer == null) {
    writeTimer = setTimeout(flushWrites, SNAPSHOT_WRITE_DELAY_MS);
    // Node (tests, scripts) should not be kept alive by a pending save.
    if (typeof writeTimer === 'object') writeTimer.unref?.();
  }
}

/** Store what is waiting now (tests; an app about to go to the background). */
export function flushSnapshots() {
  if (writeTimer != null) clearTimeout(writeTimer);
  flushWrites();
}

/**
 * Read an account's copies into memory. Only asynchronous storage needs it
 * (the iPhone app, at start-up, before the first screen).
 * @param {string | null | undefined} userId
 * @returns {Promise<void>}
 */
export async function hydrateSnapshots(userId) {
  const store = storage();
  if (!userId || !store) return;
  try {
    const mine = PREFIX + userId + ':';
    const keys = (await store.keys()).filter((key) => key.startsWith(mine));
    await Promise.all(keys.map(async (full) => {
      const key = full.slice(PREFIX.length);
      // A copy written this session is newer than the one in storage.
      if (memory.has(key)) return;
      const value = decode(await store.getItem(full));
      if (!memory.has(key)) memory.set(key, value);
    }));
  } catch {
    // No copies: every screen loads the way it did before there were any.
  }
}

/**
 * Sign-out: remove every account's copies from memory and from the device.
 * @returns {Promise<void>}
 */
export async function clearSnapshots() {
  memory.clear();
  pending.clear();
  if (writeTimer != null) { clearTimeout(writeTimer); writeTimer = null; }
  const store = storage();
  if (!store) return;
  try {
    const keys = (await store.keys()).filter((key) => key.startsWith(PREFIX));
    await Promise.all(keys.map((key) => store.removeItem(key)));
  } catch {
    // Storage is unavailable; there is nothing of ours left to read either.
  }
}

/** Tests only: forget what is in memory, as a fresh start of the app would. */
export const _resetSnapshotMemory = () => {
  memory.clear();
  pending.clear();
  if (writeTimer != null) { clearTimeout(writeTimer); writeTimer = null; }
};
