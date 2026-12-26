/**
 * Onboarding's picks, parked in this tab. OnboardingFlow keeps the stash in
 * step with every pick, so a reload of the page keeps them, and clears it on
 * Continue or Skip (found in the 26 Dec 2026 launch rehearsal: a reload lost
 * every pick). It started as the parking spot for a same-tab round trip. The Trakt
 * sign-in opens in a popup so the page stays alive; when a browser blocks the
 * popup the whole tab goes to Trakt instead, and the titles picked on step one
 * would be lost. They are stashed here before leaving and taken back when
 * ?import=trakt brings the flow home. sessionStorage: one tab, gone on close.
 */
const KEY = 'plot_onboarding_stash';
const TTL_MS = 30 * 60 * 1000;

const storage = () => {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
};

/** @param {{ seeds?: any[], picks?: any[] }} picks `picks` is Stage B's Pick 5 answers. */
export function writeOnboardingStash(picks) {
  const store = storage();
  if (!store) return false;
  try { store.setItem(KEY, JSON.stringify({ ...picks, at: Date.now() })); return true; } catch { return false; }
}

/** Forget the stash: setup is finished or skipped, or nothing is picked. */
export function clearOnboardingStash() {
  const store = storage();
  try { store?.removeItem(KEY); } catch { /* nothing to clear */ }
}

/** Returns the stash once and clears it. Null when there is none or it is stale. */
export function takeOnboardingStash() {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    store.removeItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.at !== 'number' || Date.now() - parsed.at > TTL_MS) return null;
    return {
      seeds: Array.isArray(parsed.seeds) ? parsed.seeds : [],
      picks: Array.isArray(parsed.picks) ? parsed.picks : [],
    };
  } catch { return null; }
}
