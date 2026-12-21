// What a title card on a list page knows and can do: its review and private
// note markers, and the bookmark toggle. Shared by the custom list and
// smart list pages; kept out of ListSections.jsx so that file only exports
// components (fast refresh).
import { listCardMarkers } from '@plot/core/listCardMarkers.js';
import { listWatchStatus } from '@plot/core/listWatchStatus.js';
import { MEDIA } from '../copy/media.js';

export function cardState(item, historyEntries, privateNotes, watchingItems) {
  return {
    ...listCardMarkers(item, historyEntries, privateNotes),
    watchStatus: listWatchStatus(item, historyEntries, watchingItems),
  };
}

// `readOnly`: movies and TV are read-only on their free plan (useApp().screenReadOnly).
// A toggle that would add is left out; one that removes stays.
export function cardActions(item, watchlist, readOnly = false) {
  const id = Number(item.tmdb_id);
  const type = item.media_type || 'movie';
  const normalized = { ...item, id, tmdb_id: id, media_type: type };
  const isBookmarked = watchlist.isInList(id, item);
  if (readOnly && !isBookmarked) return {};
  return {
    isBookmarked,
    bookmarkLabel: isBookmarked ? MEDIA.removeFromWatchlist : MEDIA.saveToWatchlist,
    onToggleBookmark: () => watchlist.toggle(normalized),
  };
}
