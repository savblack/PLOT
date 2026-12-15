import { useCallback, useEffect, useState } from 'react';
import { loadMediaLibrary } from './mediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

const NO_ROWS = Object.freeze([]);

/**
 * The signed-in person's books, audiobooks and games, for a library screen.
 * Off (and idle) while MEDIA_CATALOG_ENABLED is false or the person is signed
 * out, so nothing reaches the library table before the switch is flipped.
 *
 * `reload` asks again (after a failed load, or after a save elsewhere); the
 * rows already shown stay up while the new answer is on its way.
 *
 * @param {{ enabled?: boolean, signedIn?: boolean }} [options]
 * @returns {{ rows: import('./mediaLibrary.js').LibraryRow[], error: any, loading: boolean, active: boolean, reload: () => void }}
 */
export function useMediaLibrary({ enabled = true, signedIn = false } = {}) {
  const active = MEDIA_CATALOG_ENABLED && enabled && signedIn;
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    loadMediaLibrary().then(({ rows, error }) => {
      if (live) setAnswer({ attempt, rows, error });
    });
    return () => { live = false; };
  }, [active, attempt]);

  if (!active) return { rows: NO_ROWS, error: null, loading: false, active: false, reload };
  const current = answer?.attempt === attempt;
  return {
    rows: answer?.rows ?? NO_ROWS,
    error: current ? answer.error : null,
    loading: !current,
    active: true,
    reload,
  };
}
