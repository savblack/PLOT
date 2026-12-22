/**
 * Describe search as state, for the iPhone Home describe bar (iPhone only
 * since 22 Dec 2026; web's Search is not counted; see searchMatches.js). describeSearch.js
 * reads and counts a request; the matches are the picker's (useTonightPicker).
 *
 * Free accounts get a daily allowance counted on the account (5 a day);
 * `left` is what remains, or null when there is no limit.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeSearch } from './describeSearch.js';
import { fetchSearchAllowance, searchesLeft } from './searchRequests.js';
import { useTonightPicker } from './tonightPicker.js';

/**
 * @param {{
 *   platform: import('./searchRequests.js').SearchPlatform,
 *   userId?: string|null,
 *   premium: boolean,
 *   watchlistItems: any[],
 *   watchlistReady?: boolean,
 *   streamingProviders: any[]|null|undefined,
 *   region: string,
 *   askModel?: Parameters<typeof import('./pickerFromText.js').pickerRequestFromText>[1]['askModel'],
 * }} opts `askModel` is the iPhone's own language model, or null when the phone has none.
 */
export function useDescribeSearch({ platform, userId, premium, watchlistItems, watchlistReady = true, streamingProviders, region, askModel = null }) {
  const picker = useTonightPicker({ enabled: premium, storage: null, userId, watchlistItems, watchlistReady, streamingProviders, region });
  const [allowance, setAllowance] = useState(/** @type {import('./searchRequests.js').SearchAllowance|null} */ (null));
  const [request, setRequest] = useState(/** @type {string|null} */ (null));
  const [status, setStatus] = useState(/** @type {'idle'|'working'|'missed'|'limit'|'busy'|'ok'} */ ('idle'));
  // Follow-ups in one sitting share a thread; clearing the request starts another.
  const thread = useRef(/** @type {string|null} */ (null));
  const working = useRef(false);
  // Bumped by clear(): an answer that arrives after it is not drawn.
  const run = useRef(0);

  useEffect(() => {
    // Another account: nothing of the last one carries over.
    thread.current = null;
    run.current += 1;
    /* eslint-disable react-hooks/set-state-in-effect -- a reset when the account changes, not a derived value */
    setAllowance(null);
    setRequest(null);
    setStatus('idle');
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!userId) return undefined;
    let alive = true;
    fetchSearchAllowance(platform).then(({ allowance: next }) => { if (alive && next) setAllowance(next); });
    return () => { alive = false; };
  }, [platform, userId]);

  const hasWatchlist = (watchlistItems?.length ?? 0) > 0;
  const submit = useCallback(async (/** @type {string} */ typed) => {
    if (working.current) return 'working';
    working.current = true;
    const mine = ++run.current;
    setStatus('working');
    let outcome;
    try {
      outcome = await describeSearch(typed, {
        platform, threadId: thread.current,
        readContext: { hasServices: picker.hasServices, hasWatchlist, askModel },
      });
    } catch {
      // Reading and recording both answer rather than throw; this is the net under them.
      if (mine === run.current) setStatus('idle');
      return 'empty';
    } finally {
      working.current = false;
    }
    // The count is the account's whatever happened on screen since.
    if (outcome.admission) {
      const { used, limit, unlimited, threadId } = outcome.admission;
      setAllowance({ used, limit, unlimited });
      if (threadId) thread.current = threadId;
    }
    // Cleared (or the words changed) while it was being read: draw nothing.
    if (mine !== run.current) return 'empty';
    if (outcome.status !== 'ok' || !outcome.request) {
      // A refused request has no matches, so the last request's are put away.
      if (outcome.status === 'limit' || outcome.status === 'busy') { setRequest(null); picker.backToOptions(); }
      setStatus(outcome.status === 'empty' ? 'idle' : outcome.status);
      return outcome.status;
    }
    setRequest(outcome.text);
    setStatus('ok');
    picker.applyRequest(outcome.request.options, 'five');
    return 'ok';
  }, [platform, picker.hasServices, picker.applyRequest, picker.backToOptions, hasWatchlist, askModel]); // eslint-disable-line react-hooks/exhaustive-deps -- the two picker members are stable; the picker object is new every render

  const clear = useCallback(() => {
    thread.current = null;
    run.current += 1;
    setRequest(null);
    setStatus('idle');
    picker.backToOptions();
  }, [picker.backToOptions]); // eslint-disable-line react-hooks/exhaustive-deps -- as above
  /** Takes the "could not work that out" line away once the text changes. */
  const dismissMissed = useCallback(() => setStatus(now => (now === 'missed' ? 'idle' : now)), []);

  return {
    picker,
    /** The request whose matches are showing, or null. */
    request,
    status,
    allowance,
    /** Searches left today, or null when not limited or not known yet. */
    left: allowance ? searchesLeft(allowance) : null,
    submit, clear, dismissMissed,
  };
}
