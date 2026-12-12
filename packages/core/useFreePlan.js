import { useCallback, useEffect, useMemo, useState } from 'react';
import { chooseFreeType, freePlanAccess, loadFreePlan } from './freeType.js';
import { on, FREE_PLAN_CHANGED_EVENT } from './events.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

/**
 * What the signed-in person can track on their plan, for a screen deciding
 * which controls to draw ("one type is free", freeType.js).
 *
 * Idle while MEDIA_CATALOG_ENABLED is off: there is nothing to choose between
 * until books and games exist, so nothing is read and everything is open.
 * Everything is also open while the plan is loading and when the read fails:
 * a screen never hides a control on a guess, and the database refuses what it
 * must.
 *
 * Premium comes with the plan, from the database. `isPremium` is the app's
 * own copy: when it changes (back from checkout) the plan is read again, and
 * a true there opens everything at once.
 *
 * `access.needsChoice` is the cue for the question (the 14 days are over, not
 * Premium, nothing picked). `choose` saves the answer and every mounted copy
 * of this hook follows.
 *
 * @param {{ userId?: string|null, isPremium?: boolean|null, source?: string }} [account]
 * @returns {{ access: import('./freeType.js').TypeAccess, ready: boolean,
 *   choose: (type: string) => Promise<{ ok: boolean, freeType: string|null, alreadyChosen: boolean, error: any }> }}
 */
export function useFreePlan({ userId = null, isPremium = false, source = 'unknown' } = {}) {
  const active = MEDIA_CATALOG_ENABLED && Boolean(userId);
  const [held, setHeld] = useState(null);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    // Keyed by Premium too, so a change there is a fresh read.
    const read = () => loadFreePlan(`${userId}:${isPremium}`).then((plan) => {
      // `at` is when it was read: the 14 days are judged once per read, so a
      // page does not change under somebody at the stroke of the hour.
      if (live && !plan.error) setHeld({ userId, plan, at: Date.now() });
    });
    read();
    const stop = on(FREE_PLAN_CHANGED_EVENT, read);
    return () => { live = false; stop(); };
  }, [active, userId, isPremium]);

  const current = active && held?.userId === userId ? held : null;
  const access = useMemo(
    () => freePlanAccess(current?.plan, { isPremium: isPremium === true, now: current?.at }),
    [current, isPremium],
  );
  const choose = useCallback((type) => chooseFreeType(type, { source }), [source]);

  return { access, ready: Boolean(current), choose };
}
