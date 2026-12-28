import { useState, useEffect } from 'react';
import { supabase } from './supabase.js';
import { tmdb, getTmdbRegion } from './tmdb.js';

// Canonical list of the platforms we publish a real OFFICIAL Top 10 for. This
// section is intentionally hard-coded and independent of the user's own
// streaming selections — it always shows the same official charts, in this
// order. `match` locates the platform's TMDB watch-provider entry so we can
// reuse its logo without hard-coding any TMDB paths.
export const OFFICIAL_PLATFORMS = [
  { key: 'netflix', name: 'Netflix',            match: /netflix/i },
  { key: 'prime',   name: 'Amazon Prime Video', match: /prime video|amazon prime/i },
  { key: 'max',     name: 'Max',                match: /^max$|hbo max/i },
  { key: 'apple',   name: 'Apple TV',           match: /apple tv/i },
  { key: 'disney',  name: 'Disney Plus',        match: /disney/i },
];

// Reads OFFICIAL streaming Top 10 charts for the user's region from the
// platform_charts table (populated by scripts/sync-netflix-top10.mjs and
// scripts/sync-streaming-top10.mjs). Unlike the TMDB-popularity lists these are
// the platforms' real charts.
//
// Returns an ORDERED array of ready-to-render platform objects
// { key, id, name, logo_path, official, movies, tv } for every official
// platform that currently has synced chart data. Platforms with no rows are
// omitted entirely, so the section only ever shows charts we actually have.
// Only TMDB-matched rows are included (so cards stay clickable); each keeps its
// true chart rank. A show that charts more than once (Netflix lists each season
// as its own entry, so "The Gentlemen" S1 and S2 are two rows that resolve to
// one TMDB id) is shown once, at its best rank — see groupChartRows.
/**
 * @typedef {{ id: number, title: string, poster_path: string | null,
 *             media_type: 'movie' | 'tv', _rank: number }} PlatformChartItem
 * @typedef {{ key: string, id: string, name: string, logo_path: string | null,
 *             official: true, movies: PlatformChartItem[], tv: PlatformChartItem[] }} PlatformChart
 */
/**
 * Group matched chart rows (already sorted by rank ascending) into per-platform
 * movie/tv lists. Pure, so it can be unit-tested without Supabase.
 *
 * Repeat appearances of one TMDB title within a platform + media type are
 * collapsed to the first (best-ranked) row. Ranks are the chart's own, so a
 * list may skip numbers — e.g. when rank 8 was an unmatched title or a repeat.
 *
 * @param {Array<{ platform: string, media_type: 'movie'|'tv', rank: number,
 *   tmdb_id: number, tmdb_title: string, poster_path: string | null }>} rows
 * @returns {Record<string, { movies: PlatformChartItem[], tv: PlatformChartItem[] }>}
 */
export function groupChartRows(rows) {
  const byPlatform = {};
  const seen = new Set();
  for (const r of rows) {
    const key = `${r.platform}\u001f${r.media_type}\u001f${r.tmdb_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = (byPlatform[r.platform] ||= { movies: [], tv: [] });
    (r.media_type === 'movie' ? p.movies : p.tv).push({
      id: r.tmdb_id,
      title: r.tmdb_title,
      poster_path: r.poster_path,
      media_type: r.media_type,
      _rank: r.rank,
    });
  }
  return byPlatform;
}

/**
 * The charts to show someone. With no services picked, or none of theirs
 * among the platforms that publish a chart, that is every chart (the default
 * set). Otherwise only the charts of the services they picked, in the usual order.
 * @template {{ key: string }} T
 * @param {T[]} platforms
 * @param {Array<{ name?: string | null }> | null | undefined} services
 * @returns {T[]}
 */
export function chartsForServices(platforms, services) {
  const names = (services ?? []).map(s => s?.name || '').filter(Boolean);
  if (!names.length) return platforms;
  const mine = platforms.filter(p => {
    const def = OFFICIAL_PLATFORMS.find(d => d.key === p.key);
    return !!def && names.some(name => def.match.test(name));
  });
  return mine.length ? mine : platforms;
}

export function usePlatformCharts() {
  const [platforms, setPlatforms] = useState(/** @type {PlatformChart[]} */ ([]));

  useEffect(() => {
    let cancelled = false;
    const region = getTmdbRegion();

    async function load() {
      const { data: rows, error } = await supabase
        .from('platform_charts')
        .select('platform, media_type, rank, tmdb_id, tmdb_title, poster_path')
        .eq('region', region)
        .eq('match_state', 'matched')
        .order('rank', { ascending: true });

      if (cancelled || error || !rows?.length) return;

      const byPlatform = groupChartRows(rows);

      // Resolve each platform's logo from TMDB's watch-provider list (matched by
      // name) so we never hard-code a logo path. Failure is non-fatal — the
      // section simply falls back to initials.
      let providerList = [];
      try {
        const res = await tmdb.getWatchProvidersForRegion('tv', region);
        providerList = res?.results || [];
      } catch { /* logos are optional */ }

      const resolved = OFFICIAL_PLATFORMS
        .map((def) => {
          const chart = byPlatform[def.key];
          if (!chart || (!chart.movies.length && !chart.tv.length)) return null;
          const provider = providerList.find(p => def.match.test(p.provider_name || ''));
          return {
            key: def.key,
            id: def.key,
            name: def.name,
            logo_path: provider?.logo_path || null,
            official: true,
            movies: chart.movies,
            tv: chart.tv,
          };
        })
        .filter(Boolean);

      if (!cancelled) setPlatforms(resolved);
    }

    load();
    return () => { cancelled = true; };
  }, []);

  return platforms;
}
