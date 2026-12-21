import { ALL_TYPES } from '@plot/core/mediaFilters.js';
import { posterUrl } from '../utils/images.js';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import ScrollRail from './ScrollRail.jsx';
import RailArrows from './RailArrows.jsx';
import { useRailScroll } from '../hooks/useRailScroll.js';
import { MEDIA } from '../copy/media.js';
import { cardMetaLine } from '@plot/core/media.js';
import { SaveButton, FavoriteButton } from './TitleActions.jsx';
import GroupedFilterMenu from './GroupedFilterMenu.jsx';
import { TYPE_ROWS } from './sideFilterRows.js';

// The rails and cards that New Releases, Browse, Tonight and the curated
// lists share (they used to live in the old Home, DiscoverView.jsx).

/* ── Rail ── */
/* Both rails are ScrollRail: it carries the drag behaviour these used to wire
   up themselves, plus the chevron controls a pointer needs. */
function Rail({ rail, children }) {
  return (
    <ScrollRail
      rail={rail}
      style={{ paddingLeft: 'var(--discover-rail-gut, var(--gut))', paddingRight: 'var(--discover-rail-gut, var(--gut))', paddingTop: '0.25rem', paddingBottom: '1rem' }}
    >
      {children}
    </ScrollRail>
  );
}

/* The section banner: a Gabarito title, an optional subtitle, and a slot on the
   right for the rail's scroll arrows or a "See all" link.

   `subtitle` is deliberately optional rather than an always-present kicker: a
   line under every shelf is noise by the third one. Pass it only where the
   title does not already say it — "Top 10 by Platform" needs to say whose
   ranking it is; "Hot Right Now" says where "hot" comes from (TMDB's
   trending-today list), because the title alone does not. */
export function DiscoverSectionHeader({ subtitle, title, headerRight }) {
  return (
    <div className="discover-section-header">
      <div className="discover-section-heading">
        <h2 className="discover-section-title">{title}</h2>
        {subtitle && <span className="discover-section-sub">{subtitle}</span>}
      </div>
      {headerRight && <div className="discover-section-actions">{headerRight}</div>}
    </div>
  );
}

/* A section whose body is a rail. Owns the scroll state so the header can
   carry the arrows while the rail itself holds the cards. */
export function RailSection({ id, title, subtitle, sectionClassName = 'discover-section', headerRight, children }) {
  const rail = useRailScroll();

  return (
    <section id={id} className={sectionClassName}>
      <DiscoverSectionHeader
        title={title}
        subtitle={subtitle}
        headerRight={<>{headerRight}<RailArrows rail={rail} /></>}
      />
      <Rail rail={rail}>{children}</Rail>
    </section>
  );
}

/* The New Releases header row. The grouped filter is retained only as the
   mobile bottom sheet; the desktop trigger is hidden. */
export function DiscoverToolbar({ typeFilters, setTypeFilters, genreFilters, setGenreFilters, genres = [] }) {
  return (
    <div className="page-toolbar">
      <div className="home-toolbar-actions">
        <GroupedFilterMenu
          mobileControls
          ariaLabel="Filter discover"
          groups={[
            {
              heading: MEDIA.typeHeading,
              allLabel: MEDIA.allTypes,
              options: TYPE_ROWS,
              value: typeFilters,
              onChange: setTypeFilters,
              defaultValue: ALL_TYPES,
            },
            {
              heading: MEDIA.genreHeading,
              allLabel: MEDIA.allGenres,
              columns: 2,
              options: genres.map(genre => ({ id: genre.id, label: genre.name })),
              value: genreFilters,
              onChange: setGenreFilters,
            },
          ]}
        />
      </div>
    </div>
  );
}

/* ── Poster card with optional rank numeral ──
   Fav/Save stay real, always-visible buttons anchored to .media-card
   (position:relative) rather than nested inside the "view details" button,
   so no control ends up nested inside another one. A ranked card wraps its
   poster in the frame that cuts the numeral (.rank-cut in app.css); the
   numeral comes after the poster so it is drawn on the artwork. */
export function RankedCard({ item, rank, showRank = true, showMeta = true, openPanel, watchlist, source }) {
  const art = useUserArtwork();
  const title = item.title || item.name;
  const img   = posterUrl(displayPosterPath(art.apply(item)), 'w185');
  const type  = item.media_type || 'movie';
  const openDetails = () => openPanel(item.id, type, source);
  const poster = (
    <div className="media-card-img">
      {img
        ? <img src={img} alt={title} loading="lazy" />
        : <div className="media-card-img-placeholder" />
      }
    </div>
  );
  return (
    <div className={`media-card${showRank ? ' media-card--ranked' : ''}`}>
      <button type="button" className="media-card-hit interactive-surface" onClick={openDetails} aria-label={`View details for ${title}`}>
        {showRank
          ? (
            <div className="rank-cut-frame">
              {poster}
              <span className="rank-cut">{rank}</span>
            </div>
          )
          : poster
        }
        <div className="media-card-title">{title}</div>
        {showMeta && <div className="media-card-meta">{cardMetaLine(item)}</div>}
      </button>
      <FavoriteButton item={item} />
      <SaveButton item={item} watchlist={watchlist} />
    </div>
  );
}
