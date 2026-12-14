// The decisions inside trakt-sync that are worth testing on their own: which
// failures are worth another try, how far back a repeat sync asks Trakt for
// history, and what is safe to store where a person (or a log) can read it.

/** Trakt answered 401: the stored session no longer works. */
export class TraktAuthError extends Error {
  constructor(msg: string) { super(msg); this.name = 'TraktAuthError'; }
}

/** Trakt answered with an error status. The message carries the path only, never a token. */
export class TraktHttpError extends Error {
  readonly status: number;
  constructor(status: number, path: string) {
    super(`Trakt API error ${status} at ${path}`);
    this.name = 'TraktHttpError';
    this.status = status;
  }
}

/** A queued change that can never be sent as it is (for example, no title id in it). */
export class OutboxPayloadError extends Error {
  constructor(msg: string) { super(msg); this.name = 'OutboxPayloadError'; }
}

// ── Outbox retries ────────────────────────────────────────────────────────────

/** A queued change is tried on this many syncs before it is given up on. */
export const OUTBOX_MAX_ATTEMPTS = 5;

/**
 * 'retry'      the same request may well work later: Trakt is rate limiting
 *              (429), slow (408), down (5xx) or unreachable (network error,
 *              timeout), or the session needs refreshing (401).
 * 'permanent'  Trakt understood and said no (any other 4xx), or the row cannot
 *              be turned into a request at all. Sending it again changes nothing.
 */
export function traktFailureKind(err: unknown): 'retry' | 'permanent' {
  if (err instanceof OutboxPayloadError) return 'permanent';
  if (err instanceof TraktHttpError) {
    return err.status === 408 || err.status === 429 || err.status >= 500 ? 'retry' : 'permanent';
  }
  return 'retry';
}

/**
 * What to store on an outbox row whose send failed. `attempts` already counts
 * this try.
 *
 * A retryable failure leaves the row 'pending' so the next sync picks it up,
 * until the attempts run out. `stop` then ends this run's queue: the rows behind
 * it would hit the same outage, and sending a later "remove" ahead of an earlier
 * "add" for the same title would leave Trakt in the wrong state.
 */
export function outboxFailure(attempts: number, err: unknown): { status: 'pending' | 'error'; lastError: string; stop: boolean } {
  const lastError = safeTraktError(err);
  if (traktFailureKind(err) === 'permanent') return { status: 'error', lastError, stop: false };
  return { status: attempts >= OUTBOX_MAX_ATTEMPTS ? 'error' : 'pending', lastError, stop: true };
}

// ── Stored error text ─────────────────────────────────────────────────────────

/**
 * A fixed sentence for last_error. A raw fetch error can quote the URL it was
 * calling, and a URL can carry a key; nothing from the error itself is stored.
 */
export function safeTraktError(err: unknown): string {
  if (err instanceof TraktAuthError) return 'Trakt session expired. Reconnect Trakt.';
  if (err instanceof OutboxPayloadError) return 'This change could not be sent to Trakt.';
  if (err instanceof TraktHttpError) {
    return err.status === 429 ? 'Trakt is busy. It will be tried again.' : `Trakt returned an error (${err.status}).`;
  }
  const name = (err as { name?: unknown } | null)?.name;
  if (name === 'TimeoutError' || name === 'AbortError') return 'Trakt did not respond in time.';
  return 'Sync could not finish.';
}

// ── Has the history changed? ─────────────────────────────────────────────────

/**
 * Trakt's clock and ours are not the same clock. An activity time this close
 * before our last sync is treated as possibly after it, and pulled again.
 */
export const ACTIVITY_MARGIN_MS = 5 * 60 * 1000;

/**
 * Which halves of the watch history a sync has to download, given Trakt's
 * GET /sync/last_activities answer.
 *
 * That answer carries, per section, the time the person last changed something
 * (`movies.watched_at`, `episodes.watched_at`): the time of the change, not the
 * date they said they watched it. So a film added today as "watched on release
 * day, 2019" moves `movies.watched_at` to today, and is caught here. (Asking
 * the history endpoint for plays since a date would miss it.)
 *
 * A half is skipped only when its time is readable and clearly before the last
 * good sync. Everything else pulls it in full, exactly as before: a first sync,
 * a full sync, a failed or oddly shaped answer, a missing or null time, a time
 * inside the margin. Pulling when nothing changed costs time; skipping when
 * something changed loses history.
 */
export function historySectionsToPull(
  activities: unknown, lastSyncAt: string | null | undefined, full = false, marginMs = ACTIVITY_MARGIN_MS,
): { movies: boolean; shows: boolean } {
  const everything = { movies: true, shows: true };
  if (full || !lastSyncAt) return everything;
  const last = Date.parse(lastSyncAt);
  if (!Number.isFinite(last)) return everything;
  if (!activities || typeof activities !== 'object' || Array.isArray(activities)) return everything;
  const changed = (section: string) => {
    const part = (activities as Record<string, unknown>)[section];
    const value = part && typeof part === 'object' ? (part as Record<string, unknown>).watched_at : undefined;
    if (typeof value !== 'string') return true;
    const at = Date.parse(value);
    return !Number.isFinite(at) || at >= last - marginMs;
  };
  // Trakt files a show's plays under its episodes.
  return { movies: changed('movies'), shows: changed('episodes') };
}

// ── Watchlist: seen stamps and going stale ────────────────────────────────────
//
// Two syncs for one account can overlap. Each reads the Trakt watchlist at its
// own moment, so neither may undo what the other learned. Two rules do that:
//
//   1. last_seen_at only moves forward (laterStamp). A run that read Trakt
//      earlier but writes later cannot pull a row's stamp back.
//   2. A run stamps what it saw with a time taken AFTER its read finished
//      (seenAt), and marks stale only rows last seen BEFORE its read began
//      (staleBefore), and never a row with no stamp yet.
//
// Why no title on Trakt can end stale: say run R marks row X stale while X is on
// Trakt. X was not in R's read (R stamps its own rows with seenAt, which is not
// before staleBefore), so X was added after R's read began. Any run that did see
// X read Trakt after that, so stamped it with a time after R's read began, and
// rule 1 keeps it there. A row just inserted and not yet stamped has no stamp,
// and is left alone. Either way X is not "before staleBefore".

/** Slack for two function instances whose clocks differ slightly. */
export const STALE_MARGIN_MS = 60_000;

/** The two times one sync uses. `fetchStartedMs` is taken before the watchlist is asked for, `nowMs` after it arrived. */
export function watchlistStamps(fetchStartedMs: number, nowMs: number, marginMs = STALE_MARGIN_MS): { seenAt: string; staleBefore: string } {
  return {
    seenAt: new Date(Math.max(nowMs, fetchStartedMs)).toISOString(),
    staleBefore: new Date(fetchStartedMs - marginMs).toISOString(),
  };
}

/** Rule 1, as the stamping update applies it: write only over nothing or an older time. */
export function laterStamp(existing: string | null, seenAt: string): string {
  return existing !== null && Date.parse(existing) >= Date.parse(seenAt) ? existing : seenAt;
}

/** Rule 2, as the stale update applies it. */
export function judgedStale(lastSeenAt: string | null, staleBefore: string): boolean {
  return lastSeenAt !== null && Date.parse(lastSeenAt) < Date.parse(staleBefore);
}

// ── Watchlist rows with and without a poster ──────────────────────────────────

/**
 * Split rows into those that carry a poster and those that do not, with the
 * poster_path key removed from the second group.
 *
 * A bulk upsert sends one column list for the whole call (the union of every
 * row's keys) and writes null where a row lacks one, so a row with no poster in
 * the same call as rows with one would still blank a poster the list already
 * has. Each group goes in its own call: the second never names the column, so
 * the database leaves it as it is.
 */
export function splitByPoster<T extends { poster_path?: string | null }>(
  rows: T[],
): { withPoster: T[]; withoutPoster: Array<Omit<T, 'poster_path'>> } {
  const withPoster: T[] = [];
  const withoutPoster: Array<Omit<T, 'poster_path'>> = [];
  for (const row of rows) {
    if (row.poster_path) { withPoster.push(row); continue; }
    const { poster_path: _none, ...rest } = row;
    withoutPoster.push(rest);
  }
  return { withPoster, withoutPoster };
}
