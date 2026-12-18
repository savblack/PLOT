import { useEffect, useRef } from 'react';
import { tmdb } from '@plot/core/tmdb.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { readPendingPicks, keepPendingPicks, clearPendingPicks, PENDING_PICKS_SOURCE } from '../utils/pendingPicks.js';
import { drainPendingPicks } from '../utils/drainPendingPicks.js';
import { track, EVENTS } from '../lib/analytics.js';

// The same beat usePendingSave waits, so these lookups stay out of the first
// Discover burst (which is what trips the proxy's per-IP limit).
const PROCESS_DELAY_MS = 600;

/**
 * Saves the titles a visitor picked on the theplot.tv homepage before they had
 * an account (try before sign-up), once they reach the signed-in app.
 *
 * Runs in the app shell so it reuses the watchlist's own add path. Picks TMDB
 * could not look up just now stay stored for the next load; everything else is
 * settled, then one toast, one try_list_saved event with the totals, and a
 * cookie on .theplot.tv that tells the homepage to forget its copy of the list.
 *
 * @param {object}   args
 * @param {object}   args.user       Supabase auth user (or null)
 * @param {object}   args.watchlist  useWatchlist() return value
 * @param {function} [args.onResult] ({ status, message }) => void  (toast)
 */
export function usePendingPicks({ user, watchlist, onResult }) {
  const processing = useRef(false);
  const { loading, addToList, isInList } = watchlist;

  // The loop below outlives the render that started it, and each add changes
  // the watchlist. Read the newest functions each time rather than the ones
  // captured when the effect ran.
  const latest = useRef({ addToList, isInList, onResult });
  useEffect(() => { latest.current = { addToList, isInList, onResult }; });

  useEffect(() => {
    if (!user?.id || loading || processing.current) return undefined;
    const pending = readPendingPicks();
    if (!pending) return undefined;

    processing.current = true;
    let cancelled = false;
    let started = false;
    const timer = setTimeout(() => {
      started = true;
      (async () => {
        try {
          const run = await drainPendingPicks(
            { picks: pending.picks, source: PENDING_PICKS_SOURCE },
            {
              getDetails: tmdb.getDetails,
              isInList: (id, ref) => latest.current.isInList(id, ref),
              addToList: (item, opts) => latest.current.addToList(item, opts),
              track,
              EVENTS,
            },
          );
          const tally = {
            saved: pending.tally.saved + run.saved,
            already_saved: pending.tally.already_saved + run.already_saved,
            failed: pending.tally.failed + run.failed,
          };
          if (run.remaining.length) {
            keepPendingPicks(run.remaining, tally);
            return;
          }
          clearPendingPicks();
          track(EVENTS.TRY_LIST_SAVED, {
            picked: tally.saved + tally.already_saved + tally.failed,
            ...tally,
          });
          if (tally.saved + tally.already_saved > 0) {
            // The homepage reads this and drops its own copy of the list.
            document.cookie = 'plot_try_saved=1; domain=.theplot.tv; path=/; max-age=86400; SameSite=Lax';
          }
          if (cancelled) return;
          if (tally.saved > 0) {
            latest.current.onResult?.({ status: 'success', message: SHARING.picksSaved(tally.saved) });
          } else if (tally.failed > 0) {
            latest.current.onResult?.({ status: 'error', message: SHARING.picksFailed });
          }
        } catch (e) {
          // Unexpected throw: the picks stay stored so a reload can retry.
          console.error('[usePendingPicks] failed to save the homepage picks:', e);
        } finally {
          processing.current = false;
        }
      })();
    }, PROCESS_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      // Torn down before the run began: release the guard so a later mount can
      // pick the stored list back up. Once started, its own finally clears it.
      if (!started) processing.current = false;
    };
  }, [user?.id, loading]);
}
