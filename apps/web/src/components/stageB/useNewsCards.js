import { useCallback } from 'react';
import { newsMetaLine, newsOpenedProps } from '@plot/core/news.js';
import { useReadingList } from '@plot/core/useReadingList.js';
import { useShare } from '../../hooks/useShare.js';
import { track, EVENTS } from '../../lib/analytics.js';

/**
 * A news story as the card NewsShelf draws, with what its actions do. Shared
 * by Home's "In the news" shelf and the profile's Reading list, so a story
 * behaves the same on both.
 *
 * @param {{ userId?: string | null, openPanel: (id: number, mediaType: string, source?: string) => void, source?: string }} options
 */
export function useNewsCards({ userId, openPanel, source = 'home_news' }) {
  const reading = useReadingList({ userId });
  const { share } = useShare();
  const toCard = useCallback((post) => ({
    key: String(post.id),
    source: post.source_name,
    headline: post.headline,
    meta: newsMetaLine(post),
    url: post.url,
    title: post.media_title,
    backdropPath: post.backdrop_path,
    posterPath: post.poster_path,
    // The link is a real link and opens by itself; this only counts the open.
    onRead: () => track(EVENTS.NEWS_POST_OPENED, newsOpenedProps(post)),
    onOpenTitle: () => openPanel(post.tmdb_id, post.media_type, source),
    // The publication's own link and headline, nothing of Plot's added.
    onShare: () => share({ url: post.url, title: post.headline, event: EVENTS.NEWS_POST_SHARED, eventProps: newsOpenedProps(post) }),
    // To the reading list, never the watchlist (Savannah, 29 Dec 2026).
    saved: reading.isSaved(post.id),
    onToggleSave: () => { void reading.toggle(post); },
  }), [reading, share, openPanel, source]);
  return { toCard, readingList: reading.posts };
}
