import { useEffect, useState } from 'react';
import { loadPickTitles } from './onboardingPick5.js';
import { searchKindHasTrending } from './searchStageB.js';

/**
 * "Trending now" on the Search page: this week's titles for the chip that is
 * picked (All, Movies, TV, Anime). The same lists Pick 5 opens with, so a
 * title someone saw there is here too. Books and Games have none: it answers
 * an empty list straight away for them (searchKindHasTrending).
 *
 * @param {Parameters<typeof loadPickTitles>[0]} tmdb must be stable across renders
 * @param {import('./searchStageB.js').SearchKindFilter} kind
 * @param {{ enabled?: boolean }} [options] off while a search is showing
 * @returns {{ items: any[], loading: boolean, failed: boolean, retry: () => void }}
 */
export function useSearchTrending(tmdb, kind, { enabled = true } = {}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(/** @type {Record<string, { ok: boolean, items: any[] }>} */ ({}));
  const slot = `${kind}:${attempt}`;
  // Books and Games have no trending list: they are found by searching.
  const has = searchKindHasTrending(kind);
  useEffect(() => {
    if (!enabled || !has || loaded[slot]) return undefined;
    let active = true;
    loadPickTitles(tmdb, kind, 0).then(load => {
      // TMDB names a show `name` and a movie `title`; the cards read `title`, so a
      // show had no name on its card and VoiceOver said "Open undefined".
      const items = (load.items ?? []).map(item => (item?.title ? item : { ...item, title: item?.name || '' }));
      if (active) setLoaded(now => ({ ...now, [slot]: { ok: load.ok, items } }));
    });
    return () => { active = false; };
    // tmdb is stable; `loaded` is read to skip a list already fetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, has, slot]);
  const now = loaded[slot];
  if (!has) return { items: [], loading: false, failed: false, retry: () => {} };
  return {
    items: now?.items ?? [],
    loading: enabled && !now,
    failed: !!now && !now.ok,
    retry: () => setAttempt(n => n + 1),
  };
}
