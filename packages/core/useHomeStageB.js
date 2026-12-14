import { useEffect, useMemo, useState } from 'react';
import { searchSeedTitles } from './onboardingSeed.js';
import { upNextDetail } from './homeStageB.js';

/**
 * Data hooks for Stage B Home (homeStageB.js holds the rules). Shared by web
 * and iPhone: pass the platform's TMDB client in. Every request here is one
 * the TMDB client caches, so Home opening twice does not fetch twice.
 */

/**
 * Episode name, runtime and service for each Up next row.
 * @param {import('./homeStageB.js').HomeUpNextRow[]} rows
 * @param {{ tmdb: any, region: string, services: Array<{ id: number, name: string }> }} opts
 * @returns {Map<string, import('./homeStageB.js').HomeUpNextDetail>}
 */
export function useHomeUpNextDetails(rows, { tmdb, region, services }) {
  const key = rows.map(r => `${r.key}:${r.season ?? ''}`).join(',');
  const [state, setState] = useState(/** @type {{ key: string, payloads: Map<string, { details?: any, season?: any }> }} */ ({ key: '', payloads: new Map() }));
  useEffect(() => {
    if (!key) return;
    let active = true;
    Promise.all(rows.map(async row => {
      const [details, season] = await Promise.all([
        (row.mediaType === 'movie' ? tmdb.getMovieDetails(row.tmdbId) : tmdb.getTVDetails(row.tmdbId)).catch(() => null),
        row.mediaType === 'tv' && row.season ? tmdb.getSeason(row.tmdbId, row.season).catch(() => null) : null,
      ]);
      return /** @type {[string, { details?: any, season?: any }]} */ ([row.key, { details, season }]);
    })).then(pairs => { if (active) setState({ key, payloads: new Map(pairs) }); });
    return () => { active = false; };
    // rows is captured through key; tmdb is a stable module object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return useMemo(() => {
    const out = new Map();
    for (const row of rows) {
      const payloads = state.payloads.get(row.key);
      if (payloads) out.set(row.key, upNextDetail(row, payloads, { region, services }));
    }
    return out;
    // rows is captured through key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state, region, services]);
}

/**
 * The raw lists behind the "save more" rails: TMDB's recommendations for the
 * seed title, and what is popular this week. homeStageB.js railTitles cleans
 * them.
 * @param {{ tmdb: any, seed: { id: number, media_type: 'movie' | 'tv' } | null, popular?: boolean }} opts
 * @returns {{ similar: any[], popular: any[], loading: boolean }}
 */
export function useHomeRailSources({ tmdb, seed, popular = true }) {
  const seedKey = seed ? `${seed.media_type}:${seed.id}` : '';
  const [similar, setSimilar] = useState(/** @type {{ key: string, items: any[] }} */ ({ key: '', items: [] }));
  const [week, setWeek] = useState(/** @type {{ done: boolean, items: any[] }} */ ({ done: false, items: [] }));
  useEffect(() => {
    if (!seed || !seedKey) return;
    let active = true;
    tmdb.getRecommendations(seed.media_type, seed.id)
      .then(data => { if (active) setSimilar({ key: seedKey, items: (data?.results ?? []).map(item => ({ ...item, media_type: item.media_type || seed.media_type })) }); })
      .catch(() => { if (active) setSimilar({ key: seedKey, items: [] }); });
    return () => { active = false; };
    // seed is captured through seedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey]);
  useEffect(() => {
    if (!popular) return;
    let active = true;
    tmdb.getTrending('all', 'week', [1])
      .then(data => { if (active) setWeek({ done: true, items: data?.results ?? [] }); })
      .catch(() => { if (active) setWeek({ done: true, items: [] }); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popular]);
  return {
    similar: similar.key === seedKey ? similar.items : [],
    popular: week.items,
    loading: (!!seedKey && similar.key !== seedKey) || (popular && !week.done),
  };
}

const SEARCH_DELAY_MS = 350;

/**
 * The quick-add search on the "Get set up" card: movies and shows for what
 * was typed, after a short pause.
 * @param {any} tmdb
 * @param {string} query
 * @returns {{ items: any[], searching: boolean, failed: boolean, active: boolean }}
 */
export function useQuickAddSearch(tmdb, query) {
  const q = query.trim();
  const [state, setState] = useState(/** @type {{ q: string, ok: boolean, items: any[] }} */ ({ q: '', ok: true, items: [] }));
  useEffect(() => {
    if (q.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      const load = await searchSeedTitles(tmdb, q);
      if (active) setState({ q, ok: load.ok, items: load.items });
    }, SEARCH_DELAY_MS);
    return () => { active = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const active = q.length >= 2;
  const current = active && state.q === q;
  return { items: current ? state.items : [], searching: active && !current, failed: current && !state.ok, active };
}
