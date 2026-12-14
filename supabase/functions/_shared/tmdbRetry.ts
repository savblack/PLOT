// TMDB GET with retries, for jobs where a transient failure should not skip a
// film for the day.
//
// peopleFeedJob.ts's tmdbGet has no retry: one 429 or 5xx and that call is
// counted as a failure. That is fine for jobs that tolerate gaps; the
// streaming-arrival job would rather wait a moment, because a skipped film is a
// film not checked today (it is retried tomorrow, but the two-snapshot rule
// makes every missed day a day later for a real arrival).
//
// Retries only what is worth retrying: 429 (honouring Retry-After), 5xx and
// network errors. A 4xx such as 404 is the answer and is thrown straight away.
//
// Every attempt has a time limit. Without one a TMDB connection that stalls
// holds its worker until the platform kills the whole function, and nothing the
// run had worked out gets written. A timeout is a network error like any other:
// retried, then thrown, so the caller counts "could not find out" and looks
// again next run. It is never an answer.

const TMDB_BASE = 'https://api.themoviedb.org/3';

export type RetryOptions = {
  attempts?: number;
  baseDelayMs?: number;
  /** Longest single wait, including a TMDB-requested Retry-After. */
  maxDelayMs?: number;
  /** Longest one attempt may take before it is abandoned and retried. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

export const TMDB_TIMEOUT_MS = 10_000;

/** A failed TMDB call. `status` is the HTTP status, or null when no response arrived (network error, timeout). */
export class TmdbRequestError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'TmdbRequestError';
    this.status = status;
  }
}

/**
 * True when TMDB itself answered "no" (a 4xx other than 429, such as 404): a
 * fact about the title. Everything else (timeout, network error, 429, 5xx) is
 * "could not find out", and a caller must not record it as "nothing there".
 */
export function isTmdbAnswer(err: unknown): boolean {
  const status = err instanceof TmdbRequestError ? err.status : null;
  return status !== null && status >= 400 && status < 500 && status !== 429;
}

/** Seconds or an HTTP date from a Retry-After header, as milliseconds; null if absent or unusable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

export async function tmdbGetWithRetry(path: string, key: string, options: RetryOptions = {}): Promise<any> {
  const {
    attempts = 3,
    baseDelayMs = 500,
    maxDelayMs = 5000,
    timeoutMs = TMDB_TIMEOUT_MS,
    fetchImpl = fetch,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  } = options;
  const url = `${TMDB_BASE}${path}${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}&language=en-US`;

  let lastError: TmdbRequestError | null = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let wait = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return await res.json();
      // The path only: the URL carries the API key and must never reach a log.
      lastError = new TmdbRequestError(`TMDB ${path} failed (${res.status})`, res.status);
      if (res.status !== 429 && res.status < 500) throw lastError;
      const asked = retryAfterMs(res.headers.get('Retry-After'));
      if (asked !== null) wait = Math.min(maxDelayMs, asked);
    } catch (err) {
      if (err === lastError) throw err;
      // A network error, a timeout or an unreadable body: worth another go.
      lastError = new TmdbRequestError(`TMDB ${path} failed (${err instanceof Error ? err.name : 'error'})`, null);
    }
    if (attempt < attempts) await sleep(wait);
  }
  throw lastError ?? new TmdbRequestError(`TMDB ${path} failed`, null);
}
