/**
 * A news story as the card NewsShelf draws, with what its three actions do.
 * Shared by Home's "In the news" shelf and the profile's Reading list, so a
 * story behaves the same on both.
 */
import { useCallback } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { newsMetaLine, newsOpenedProps, type NewsPost } from '@plot/core/news.js';
import { useReadingList } from '@plot/core/useReadingList.js';
import { NEWS } from '@plot/core/copy/news.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { EVENTS, track } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import type { NewsTile } from './HomeSections';

const F = HOME_STAGE_B.feed;

export function useNewsTiles({ userId, openTitle }: {
  userId: string | null | undefined;
  openTitle: (id: number, mediaType: 'movie' | 'tv') => void;
}) {
  const reading = useReadingList({ userId });
  const toTile = useCallback((post: NewsPost): NewsTile => {
    const saved = reading.isSaved(post.id);
    return {
      key: String(post.id),
      source: post.source_name,
      headline: post.headline,
      meta: newsMetaLine(post),
      title: post.media_title,
      backdropPath: post.backdrop_path,
      posterPath: post.poster_path,
      // The article opens in the system's in-app browser, over the page, so
      // closing it returns to the same place.
      onRead: () => {
        void WebBrowser.openBrowserAsync(post.url).then(
          () => track(EVENTS.NEWS_POST_OPENED, newsOpenedProps(post)),
          () => { /* no browser could open: nothing was read, nothing is counted */ },
        );
      },
      onOpenTitle: () => openTitle(post.tmdb_id, post.media_type),
      actions: [
        // To the reading list, never the watchlist (Savannah, 29 Dec 2026).
        { icon: 'bookmark', label: saved ? F.saved : F.save, filled: saved, spoken: saved ? NEWS.unsave(post.headline) : NEWS.save(post.headline), onPress: () => { void reading.toggle(post); } },
        // The publication's own link and headline, nothing of Plot's added.
        { icon: 'upload', label: F.share, spoken: NEWS.share(post.headline), onPress: () => { void shareLink({ url: post.url, title: post.headline, event: EVENTS.NEWS_POST_SHARED, eventProps: newsOpenedProps(post) }); } },
      ],
    };
  }, [reading, openTitle]);
  return { toTile, readingList: reading.posts };
}
