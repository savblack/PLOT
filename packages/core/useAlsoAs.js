import { useEffect, useState } from 'react';
import { loadAlsoAs } from './mediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

const NO_LINKS = Object.freeze([]);

/**
 * "Also as" for a movie's or show's page: the books it was made from, their
 * audiobooks, the other movies and shows made from the same book, and the
 * games made from it or that it was made from. Empty until the answer arrives, and empty for good when
 * there is none or it could not be worked out: the links are an extra, so the
 * page never waits for them or says they failed.
 *
 * Asks only for a signed-in person (the catalog-search function refuses
 * anyone else) and only while MEDIA_CATALOG_ENABLED is on. A book's,
 * audiobook's or game's own page gets its links from useMediaItem instead.
 *
 * @param {'movie'|'tv'} kind
 * @param {number|null|undefined} tmdbId The id TMDB gave for the title.
 * @param {{ signedIn?: boolean }} [options]
 * @returns {import('./mediaLibrary.js').AlsoAsLink[]}
 */
export function useAlsoAs(kind, tmdbId, { signedIn = false } = {}) {
  const active = MEDIA_CATALOG_ENABLED && signedIn && (kind === 'movie' || kind === 'tv') && Number.isInteger(tmdbId) && tmdbId > 0;
  const key = `${kind}:${tmdbId}`;
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    loadAlsoAs({ kind, tmdbId }).then((also) => { if (live) setAnswer({ key, links: also.links }); });
    return () => { live = false; };
  }, [active, kind, tmdbId, key]);

  return active && answer?.key === key ? answer.links : NO_LINKS;
}
