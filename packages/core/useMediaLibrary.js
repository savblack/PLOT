import { useCallback, useEffect, useState } from 'react';
import { forgetMediaLibrary, loadMediaLibrary, loadMediaLibraryShared } from './mediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';
import { readSnapshot, writeSnapshot } from './deviceSnapshot.js';

const SNAPSHOT = 'mediaLibrary';

const NO_ROWS = Object.freeze([]);

/**
 * The signed-in person's books, audiobooks, games, anime and manga, for a
 * screen that shows them (the Library, Home). Off (and idle) while
 * MEDIA_CATALOG_ENABLED is false or the person is signed out, so nothing
 * reaches the library table before the switch is flipped.
 *
 * With `userId`, the read is shared with every other screen that asks within
 * a short while (loadMediaLibraryShared), so Home then the Library is one
 * request. `reload` always asks again (after a failed load, or after a save
 * elsewhere); the rows already shown stay up while the new answer is on its
 * way.
 *
 * @param {{ enabled?: boolean, signedIn?: boolean, userId?: string | null }} [options]
 * @returns {{ rows: import('./mediaLibrary.js').LibraryRow[], error: any, loading: boolean, active: boolean, reload: () => void }}
 */
export function useMediaLibrary({ enabled = true, signedIn = false, userId = null } = {}) {
  const active = MEDIA_CATALOG_ENABLED && enabled && signedIn;
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState(null);
  const reload = useCallback(() => {
    forgetMediaLibrary();
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    (userId ? loadMediaLibraryShared(userId) : loadMediaLibrary()).then(({ rows, error }) => {
      // A good answer becomes the copy the next open draws from (deviceSnapshot.js).
      if (!error && userId) writeSnapshot(userId, SNAPSHOT, rows);
      if (live) setAnswer({ attempt, rows, error });
    });
    return () => { live = false; };
  }, [active, attempt, userId]);

  if (!active) return { rows: NO_ROWS, error: null, loading: false, active: false, reload };
  const current = answer?.attempt === attempt;
  // Before the first answer, the rows this device last saw stand in for it.
  const copy = answer || !userId ? null : readSnapshot(userId, SNAPSHOT);
  return {
    rows: answer?.rows ?? copy ?? NO_ROWS,
    error: current ? answer.error : null,
    loading: !current && !copy,
    active: true,
    reload,
  };
}
