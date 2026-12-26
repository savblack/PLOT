import { useCallback, useEffect, useMemo, useState } from 'react';
import { chooseFreeType, forgetFreePlan, freePlanAccess, loadFreePlan } from './freeType.js';
import { emit, on, FREE_PLAN_CHANGED_EVENT } from './events.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

const RECHECK_MIN_MS = 60_000;
// setTimeout cannot wait longer than about 24.8 days.
const RECHECK_MAX_MS = 2_000_000_000;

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
 * shouldAskFreeType(plan) is the cue for the question (freeType.js; the 14 days
 * are over, not Premium and nothing answered. `access.needsChoice` is no longer
 * it: the database reports Movies and TV for an account that has not answered).
 * `choose` saves the answer, or with `{ change:
 * true }` changes it (once every 30 days; `plan.canChange` and
 * `plan.canChangeAt` say when), and every mounted copy of this hook follows.
 *
 * @param {{ userId?: string|null, isPremium?: boolean|null, source?: string }} [account]
 * `pending` is true while a plan is being read and has not answered yet (never
 * while the hook is idle). A failed read stays pending until a read succeeds.
 *
 * @returns {{ access: import('./freeType.js').TypeAccess, plan: import('./freeType.js').FreePlan|null, ready: boolean, pending: boolean,
 *   choose: (type: string, options?: { change?: boolean }) => Promise<{ ok: boolean, freeType: string|null, alreadyChosen: boolean, error: any }> }}
 */
export function useFreePlan({ userId = null, isPremium = false, source = 'unknown' } = {}) {
  const active = MEDIA_CATALOG_ENABLED && Boolean(userId);
  const [held, setHeld] = useState(null);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    let timer = null;
    // Keyed by Premium too, so a change there is a fresh read.
    const read = () => loadFreePlan(`${userId}:${isPremium}`).then((plan) => {
      if (!live || plan.error) return;
      setHeld({ userId, plan });
      // An app left open across the end of the 14 days: ask the database
      // again when they should be over, so the question arrives without a
      // restart. The phone's clock only times the asking; the answer is the
      // database's. Never sooner than a minute, so a wrong clock cannot spin.
      clearTimeout(timer);
      // Before the 14 days begin (1 Jan 2027 for accounts made before then),
      // ask again when they should start, so Premium's extras open without a
      // restart; after that, when they should end.
      const starts = plan.trialStartsAt ? Date.parse(plan.trialStartsAt) : NaN;
      const ends = plan.trialEndsAt ? Date.parse(plan.trialEndsAt) : NaN;
      const next = !plan.trialStarted && Number.isFinite(starts) ? starts : ends;
      if (!plan.trialEnded && !plan.freeType && Number.isFinite(next)) {
        const wait = Math.min(Math.max(next - Date.now() + 1000, RECHECK_MIN_MS), RECHECK_MAX_MS);
        timer = setTimeout(() => { forgetFreePlan(); emit(FREE_PLAN_CHANGED_EVENT); }, wait);
      }
    });
    read();
    const stop = on(FREE_PLAN_CHANGED_EVENT, read);
    return () => { live = false; clearTimeout(timer); stop(); };
  }, [active, userId, isPremium]);

  const current = active && held?.userId === userId ? held : null;
  const access = useMemo(
    () => freePlanAccess(current?.plan, { isPremium: isPremium === true }),
    [current, isPremium],
  );
  const choose = useCallback(async (type, { change = false } = {}) => {
    const result = await chooseFreeType(type, { source, change });
    // Hold the answer here at once. The read that follows can fail, and the
    // question must not stay on screen after it has been answered.
    if (result.freeType) {
      setHeld((now) => (now?.userId === userId ? {
        ...now,
        plan: {
          ...now.plan,
          freeType: result.freeType,
          // It has answered, by a row of its own, even when the answer is the
          // Movies and TV it already had by default (shouldAskFreeType).
          picked: true,
          // A choice just made or changed cannot be changed again yet. Not
          // when the plan only now learns of a row (a default that was
          // answered Movies and TV, or an answer made on another device).
          ...(result.ok && !result.alreadyChosen && (now.plan.freeType !== result.freeType || now.plan.picked === false) ? { canChange: false, canChangeAt: null } : {}),
        },
      } : now));
    }
    return result;
  }, [source, userId]);

  return { access, plan: current?.plan ?? null, ready: Boolean(current), pending: active && !current, choose };
}
