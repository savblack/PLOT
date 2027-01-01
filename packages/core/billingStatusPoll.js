// One billing read per person, however many parts of the screen show it.
//
// Every part that showed billing used to run its own read and its own
// one-minute timer. On 31 Dec 2026 a single signed-in iPhone app was making
// nine identical `get_my_billing_status` requests at the top of every minute,
// all day. Now they share one: one read when the first part appears, one
// timer, and a part that appears later asks once more (joining a read already
// under way) so it never shows something older than a minute.

const REFRESH_MS = 60_000;
// A read still unanswered after this long is given up on: the next ask starts
// a new one. Requests have no time limit of their own, and one left hanging
// (an iPhone put in the background mid-request) would otherwise hold every
// later read behind it until the app restarted.
const GIVE_UP_MS = 20_000;

/**
 * @typedef {{ data: any, failed: boolean }} BillingAnswer `data` is null after a failed read.
 */

/** @type {Map<string, { listeners: Set<(answer: BillingAnswer) => void>, timer: any, reading: Promise<void> | null, startedAt: number }>} */
const watched = new Map();

/**
 * Keeps `listener` told of this person's billing status until the returned
 * function is called. `read` does the request and resolves with what the
 * database gave, or rejects; it is only ever running once per person.
 *
 * @param {string} userId
 * @param {(answer: BillingAnswer) => void} listener
 * @param {() => Promise<any>} read
 * @returns {() => void} Stop telling this listener. The timer stops with the last one.
 */
export function watchBillingStatus(userId, listener, read) {
  let watch = watched.get(userId);
  if (!watch) {
    watch = { listeners: new Set(), timer: null, reading: null, startedAt: 0 };
    watched.set(userId, watch);
  }
  const entry = watch;
  const load = () => {
    if (entry.reading && Date.now() - entry.startedAt < GIVE_UP_MS) return entry.reading;
    entry.startedAt = Date.now();
    const mine = (async () => {
      /** @type {BillingAnswer} */
      let answer;
      try {
        answer = { data: await read(), failed: false };
      } catch {
        answer = { data: null, failed: true };
      }
      // Given up on and replaced: its late answer is older than the newer read's.
      if (entry.reading !== mine) return;
      entry.reading = null;
      for (const tell of [...entry.listeners]) tell(answer);
    })();
    entry.reading = mine;
    return mine;
  };
  entry.listeners.add(listener);
  if (entry.timer === null) entry.timer = setInterval(load, REFRESH_MS);
  void load();
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size) return;
    clearInterval(entry.timer);
    entry.timer = null;
    if (watched.get(userId) === entry) watched.delete(userId);
  };
}
