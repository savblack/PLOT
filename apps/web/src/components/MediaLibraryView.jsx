import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { LIBRARY_KINDS } from '@plot/core/mediaStats.js';
import { filterLibrary, libraryCard, libraryCounts } from '@plot/core/mediaShelves.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { useApp } from '../hooks/useApp.js';
import { MEDIA_LIBRARY } from '../copy/mediaLibraryView.js';
import Chip from './Chip.jsx';
import EmptyState from './EmptyState.jsx';
import LoadingSpinner from './LoadingSpinner.jsx';
import './MediaLibraryView.css';

// Books, audiobooks, games, anime and manga, in the order the chips show.
const KINDS = LIBRARY_KINDS;

/* Web-only rendering of the Books, games and anime tab of Library. Loading, counting,
   filtering and the line under each title live in @plot/core (useMediaLibrary,
   mediaShelves), so mobile draws the same library its own way.

   Every item is the same poster a movie gets: the shared .media-card-img
   frame (2:3, cover zoomed to fill, so a square audiobook cover loses its
   sides). Savannah, 6 Dec 2026; see "One poster for every media" in
   docs/design/shared-design-system.md. Each poster opens the item's own page
   (MediaItemPage.jsx). */

/** @param {{ rows: import('@plot/core/mediaLibrary.js').LibraryRow[] }} props */
export function MediaLibraryGrid({ rows }) {
  const [kind, setKind] = useState('all');
  const counts = libraryCounts(rows);
  const total = KINDS.reduce((sum, k) => sum + counts[k].total, 0);

  if (!total) return <EmptyState title={MEDIA_LIBRARY.emptyTitle} body={MEDIA_LIBRARY.emptyBody} />;

  const shown = filterLibrary(rows, { kinds: kind === 'all' ? KINDS : [kind] });
  return (
    <div className="media-lib" translate="no">
      <div className="media-lib-filters" role="radiogroup" aria-label={MEDIA_LIBRARY.filterLabel}>
        <Chip label={MEDIA_LIBRARY.all} role="radio" quiet selected={kind === 'all'} count={total} onClick={() => setKind('all')} />
        {KINDS.map(k => (
          <Chip key={k} label={MEDIA_LIBRARY.kinds[k]} role="radio" selected={kind === k} count={counts[k].total} onClick={() => setKind(k)} />
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState body={MEDIA_LIBRARY.emptyKind[kind]} role="status" />
      ) : (
        <ul className="media-lib-grid">
          {shown.map(row => {
            const card = libraryCard(row);
            return (
              <li key={card.id} className="media-lib-card">
                <Link className="media-lib-link" to={mediaItemPath(row.media_item_id)}>
                  <div className="media-card-img">
                    {card.coverUrl
                      ? <img src={card.coverUrl} alt="" loading="lazy" />
                      : <div className="media-card-img-placeholder" aria-hidden="true">{card.title.charAt(0).toUpperCase()}</div>}
                    {card.percent != null && (
                      <div
                        className="media-lib-progress"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={card.percent}
                        aria-label={MEDIA_LIBRARY.progress(card.percent)}
                      >
                        <span style={{ width: `${card.percent}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="media-card-title">{card.title}</div>
                  <div className="media-card-meta">{card.meta}</div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function MediaLibraryView() {
  const { user } = useApp();
  const { rows, error, loading, active, reload } = useMediaLibrary({ signedIn: Boolean(user) });

  if (!active) return null;
  if (loading && !rows.length) return <LoadingSpinner />;
  if (error && !rows.length) {
    return (
      <EmptyState
        role="alert"
        title={MEDIA_LIBRARY.loadFailedTitle}
        action={<button type="button" className="btn-secondary btn-sm" onClick={reload}>{MEDIA_LIBRARY.retry}</button>}
      />
    );
  }
  return <MediaLibraryGrid rows={rows} />;
}
