import { useApp } from '../hooks/useApp.js';
import { MEDIA } from '../copy/media.js';
import Icon from './Icon.jsx';

/* The watchlist bookmark, once.

   This button was copied into MediaCard, DiscoverView (three times),
   PublicProfilePage and TonightView, each with its own drawing and its own
   accessible name ("Add to list", "Save to watchlist", "Add to watchlist").
   Every surface that puts it over or beside a title now renders this.

   `variant` only picks the existing class for where the button sits:
     card  a poster card's corner (hover-revealed glyph over artwork)
     hero  a wide hero/binge card's corner
     row   beside a list-row style card (chart rows, Just Decide cards)
   The state rule is the same everywhere: outline when off, solid when on. The
   bookmark never changes colour or turns into a tick. */

const SAVE_CLASS = { card: 'card-save-btn', hero: 'discover-hero-corner-btn', row: 'search-action-btn' };
const ON_CLASS = { save: { card: 'saved', hero: 'active', row: 'active' } };
const HERO_ICON = 16;

function titleOf(item) { return item.title || item.name || ''; }

export function SaveButton({ item, watchlist, variant = 'card', source, style }) {
  // Movies and TV are read-only on their free plan: adding is refused, so the
  // button is only drawn where it would remove.
  const readOnly = useApp()?.screenReadOnly === true;
  const id = item.id || item.tmdb_id;
  const saved = watchlist.isInList(id, item);
  if (readOnly && !saved) return null;
  const title = titleOf(item);
  const tip = saved ? MEDIA.removeFromWatchlist : MEDIA.saveToWatchlist;
  const label = variant === 'row' && title
    ? (saved ? MEDIA.removeTitleFromWatchlist(title) : MEDIA.addTitleToWatchlist(title))
    : tip;
  const toggle = e => {
    e.stopPropagation();
    // The item goes through as the surface gave it. A caller that knows the
    // media type passes it on the item; this button does not guess one.
    const next = { ...item, id };
    if (source) watchlist.toggle(next, { source }); else watchlist.toggle(next);
  };
  return (
    <button
      type="button"
      className={`${SAVE_CLASS[variant]}${saved ? ` ${ON_CLASS.save[variant]}` : ''}`}
      style={style}
      onClick={toggle}
      disabled={watchlist.loading}
      aria-label={label}
      aria-pressed={saved}
      data-tip={variant === 'row' ? tip : undefined}
    >
      <Icon name="bookmark" filled={saved} size={variant === 'hero' ? HERO_ICON : undefined} />
    </button>
  );
}
