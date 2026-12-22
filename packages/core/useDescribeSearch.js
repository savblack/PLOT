/**
 * The typed "describe what you want" search as state, for the web Search page
 * and the iPhone Home describe bar. describeSearch.js reads and counts a
 * request; the matches are the picker's (useTonightPicker), so both apps draw
 * the same titles for the same sentence.
 *
 * Free accounts get a daily allowance counted on the account (5 on iPhone, 3
 * on web); `left` is what remains, or null when there is no limit. Premium
 * also gets `history`: its own past searches (the last 90 days), to run again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeSearch } from './describeSearch.js';
import { fetchSearchAllowance, fetchSearchHistory, recentSearchTexts, searchesLeft } from './searchRequests.js';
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
 * }} opts `askModel` is the iPhone's own language model; leave it out on web.
 */
export function useDescribeSearch({ platform, userId, premium, watchlistItems, watchlistReady = true, streamingProviders, region, askModel = null }) {
  const picker = useTonightPicker({ enabled: premium, storage: null, userId, watchlistItems, watchlistReady, streamingProviders, region });
  const [allowance, setAllowance] = useState(/** @type {import('./searchRequests.js').SearchAllowance|null} */ (null));
  const [history, setHistory] = useState(/** @type {string[]} */ ([]));
  const [request, setRequest] = useState(/** @type {string|null} */ (null));
  const [status, setStatus] = useState(/** @type {'idle'|'working'|'missed'|'limit'|'busy'|'ok'} */ ('idle'));
  // Follow-ups in one sitting share a thread; clearing the request starts another.
  const thread = useRef(/** @type {string|null} */ (null));
  const working = useRef(false);

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    fetchSearchAllowance(platform).then(({ allowance: next }) => { if (alive && next) setAllowance(next); });
    if (premium) fetchSearchHistory().then(({ texts }) => { if (alive) setHistory(texts); });
    return () => { alive = false; };
  }, [platform, userId, premium]);

  const hasWatchlist = (watchlistItems?.length ?? 0) > 0;
  const submit = useCallback(async (/** @type {string} */ typed, /** @type {{ rerun?: boolean, keepMissed?: boolean }} */ { rerun = false, keepMissed = true } = {}) => {
    if (working.current) return 'working';
    working.current = true;
    setStatus('working');
    const outcome = await describeSearch(typed, {
      platform, threadId: thread.current, rerun, keepMissed,
      readContext: { hasServices: picker.hasServices, hasWatchlist, askModel },
    });
    working.current = false;
    if (outcome.admission) {
      const { used, limit, unlimited, threadId } = outcome.admission;
      setAllowance({ used, limit, unlimited });
      if (threadId) thread.current = threadId;
    }
    if (outcome.status !== 'ok' || !outcome.request) {
      setStatus(outcome.status === 'empty' ? 'idle' : outcome.status);
      return outcome.status;
    }
    setRequest(outcome.text);
    setStatus('ok');
    if (premium) setHistory(now => recentSearchTexts([{ request_text: outcome.text }, ...now.map(text => ({ request_text: text }))]));
    picker.applyRequest(outcome.request.options, 'five');
    return 'ok';
  }, [platform, premium, picker.hasServices, picker.applyRequest, hasWatchlist, askModel]); // eslint-disable-line react-hooks/exhaustive-deps -- the two picker members are stable; the picker object is new every render

  const clear = useCallback(() => {
    thread.current = null;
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
    /** Premium only: past searches, newest first. */
    history: premium ? history : [],
    submit, clear, dismissMissed,
  };
}
