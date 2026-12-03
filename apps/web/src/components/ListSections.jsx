import PrivateNote from './PrivateNote.jsx';
import { customListCreationError, isCustomListLimitError } from '@plot/core/customListCreation.js';
import { useContext, useState, useEffect, useRef } from 'react';
import { SectionFoldContext } from './sectionFold.js';
import { useApp } from '../hooks/useApp.js';
import { releaseCountdown } from '@plot/core/countdown.js';
import { posterUrl } from '../utils/images.js';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { tmdb } from '@plot/core/tmdb.js';
import { findDuplicateCustomList, LIST_VISIBILITIES, listVisibility, isListShareable } from '@plot/core/customLists.js';
import { PROFILE_PRIVACY } from '../copy/profilePrivacy.js';
import { useHistory } from '../hooks/useHistory.js';
import { favoriteWords } from '../utils/spelling.js';
import { COMMON } from '../copy/common.js';
import KebabMenu from './KebabMenu.jsx';
import { useSelection } from '../hooks/useSelection.js';
import ConfirmModal from './ConfirmModal.jsx';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import DialogActions from './DialogActions.jsx';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import EmptyState from './EmptyState.jsx';
import SearchField from './SearchField.jsx';
import { DiscoverSectionHeader } from './DiscoverView.jsx';
import { filterByTypeAndGenre } from '@plot/core/mediaFilters.js';
import { CardGrid, ListCard, SelectCircle, WatchStatusChip } from './ListCards.jsx';
import { isFinishedStatus, listProgress, listWatchStatus } from '@plot/core/listWatchStatus.js';
import { MEDIA } from '../copy/media.js';
import { TOP_LIST_SIZE } from '@plot/core/listCollections.js';
import { WATCH_TOGETHER } from '@plot/core/copy/watchTogether.js';
import { personName } from '@plot/core/watchTogether.js';
import { PersonAvatar } from './WatchTogetherParts.jsx';
import { InvitePeopleFlow, ListPeopleLine, ListPeoplePanel, ListPeopleSheet, PlusSmallIcon, SofaIcon } from './CollaborativeListParts.jsx';
import { COLLABORATIVE_LISTS } from '@plot/core/copy/collaborativeLists.js';
import { addedById, filterByAddedBy, listMembers, listOwner, watchTogetherPathFor } from '@plot/core/sharedLists.js';
import { relativeTime } from '@plot/core/date.js';
import { useNavigate } from 'react-router-dom';
import { SHOW_WATCH_TOGETHER, SHOW_SHARED_LISTS } from '../launchFeatures.js';
import { createUndoBatch, UNDO_ACTIONS } from '@plot/core/undo.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { CUSTOM_LISTS } from '@plot/core/copy/customLists.js';
import { cardActions, cardState } from './listCardActions.js';
import { DEFAULT_WATCHING_SORT, WATCHING_SORTS, parseWatchingSort, watchingSortKey } from '@plot/core/watchingOrder.js';
import { useWatchingSort } from '@plot/core/useWatchingSort.js';
import { LIST_SELECTION_KINDS, listSelectionKind, selectableIds } from '@plot/core/listSelection.js';
import { SelectionBar, SelectToggle } from './ListSelection.jsx';
import { useListSelection } from '../hooks/useListSelection.js';

function shownPoster(art, item, size = 'w185') {
  const path = displayPosterPath(art.apply(item));
  return path ? posterUrl(path, size) : null;
}

/* The lists themselves: one component per list, each rendering into a
   `Frame` it is handed. On My Lists the frame is a section on the page (the
   Watching shelf); on a list's own page it is the cover header. The list
   owns its selection state and hands the frame its header actions, so the
   trash / Done pair sits beside the title wherever the list is shown. */

export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16 }}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

export function TickIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>;
}

/* ── Search sheet for Top 5 additions ── */
export function AddToRankModal({ listType, rank, onAdd, onClose }) {
  const { user } = useApp();
  const { entries } = useHistory(user?.id);
  const [tab,     setTab]     = useState('history'); // 'history' | 'search'
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const mediaFilter = listType === 'movies' ? 'movie' : 'tv';

  const historyFiltered = entries.filter(e =>
    e.media_type === mediaFilter &&
    (!query.trim() || (e.title || '').toLowerCase().includes(query.trim().toLowerCase()))
  );

  useEffect(() => {
    if (tab !== 'search' || !query.trim()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset transient search results when search mode closes
      setResults([]);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const data = await tmdb.searchTitles(query, { mediaType: mediaFilter });
      setResults(
        (data?.results || [])
          .filter(r => r.media_type === mediaFilter)
          .slice(0, 15)
      );
      setSearching(false);
    }, 400);
    return () => clearTimeout(timer);
  }, [query, tab, mediaFilter]);

  const handleSelect = (item) => {
    // `entries` are raw `history` rows: `.id` is the row's own primary key,
    // not a TMDB id (that's `.tmdb_id`). Normalize before handing off so
    // `onAdd` always sees a TMDB-result-shaped item, same as the search tab.
    onAdd(tab === 'history' ? { ...item, id: item.tmdb_id } : item);
    onClose();
  };

  return (
    <ResponsiveDialog
      title={`Select #${rank} ${listType === 'movies' ? 'movie' : 'TV show'}`}
      onClose={onClose}
      tall
      contentClassName="responsive-dialog-content--flush"
    >
      <div className="responsive-dialog-picker">
        <div style={{ padding: '0 1rem 0.5rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <button
              className={`sub-tab-btn${tab === 'history' ? ' active' : ''}`}
              onClick={() => { setTab('history'); setQuery(''); }}
            >
              From history
            </button>
            <button
              className={`sub-tab-btn${tab === 'search' ? ' active' : ''}`}
              onClick={() => setTab('search')}
            >
              Search all
            </button>
          </div>
          <SearchField
            placeholder={tab === 'history' ? 'Filter your history…' : `Search ${listType === 'movies' ? 'movies' : 'TV shows'}…`}
            value={query}
            onChange={setQuery}
            autoFocus
          />
        </div>

        <div className="responsive-dialog-scroll">
          {searching && (
            <div className="loading-state" style={{ minHeight: 80 }}><PlotLoader size="sm" /></div>
          )}
          {tab === 'history' && historyFiltered.map(entry => (
            <ModalResultRow key={entry.id} item={entry} onSelect={handleSelect} />
          ))}
          {tab === 'history' && !historyFiltered.length && !searching && (
            <EmptyState body={`No ${listType === 'movies' ? 'movies' : 'TV shows'} in your history yet`} />
          )}
          {tab === 'search' && results.map(item => (
            <ModalResultRow key={item.id} item={item} onSelect={handleSelect} />
          ))}
          {tab === 'search' && !results.length && !searching && query.trim() && (
            <EmptyState body="No results found" />
          )}
          {tab === 'search' && !query.trim() && (
            <EmptyState body="Start typing to search" />
          )}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

function ModalResultRow({ item, onSelect }) {
  const art = useUserArtwork();
  const img = shownPoster(art, item, 'w92');
  const title = item.title || item.name || 'Unknown';
  const year  = (item.release_date || item.first_air_date || '').slice(0, 4);
  return (
    <button
      onClick={() => onSelect(item)}
      style={{
        display: 'flex', alignItems: 'center', gap: '0.75rem',
        width: '100%', padding: '0.6rem 1rem',
        border: 'none', borderBottom: '1px solid var(--border)',
        background: 'none', cursor: 'pointer', textAlign: 'left',
      }}
    >
      <div style={{
        width: 40, height: 60, borderRadius: 4, overflow: 'hidden',
        background: 'var(--surface-raised)', flexShrink: 0,
      }}>
        {img && <img src={img} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
      <div>
        <div style={{ fontWeight: 500, fontSize: '0.875rem', color: 'var(--text-primary)' }}>{title}</div>
        {year && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{year}</div>}
      </div>
    </button>
  );
}

/* ── Search sheet for Favourites and custom-list additions ── */
export function AddToFavoritesModal({ title = 'Add to Favorites', onAdd, onClose }) {
  const { user } = useApp();
  const { entries } = useHistory(user?.id);
  const [tab,     setTab]     = useState('history');
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const historyFiltered = entries.filter(e =>
    !query.trim() || (e.title || '').toLowerCase().includes(query.trim().toLowerCase())
  );

  useEffect(() => {
    if (tab !== 'search' || !query.trim()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset transient search results when search mode closes
      setResults([]);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const data = await tmdb.searchTitles(query);
      setResults(
        (data?.results || [])
          .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
          .slice(0, 15)
      );
      setSearching(false);
    }, 400);
    return () => clearTimeout(timer);
  }, [query, tab]);

  const handleSelect = (item) => {
    // `entries` are raw `history` rows: `.id` is the row's own primary key,
    // not a TMDB id (that's `.tmdb_id`). Normalize before handing off so
    // `onAdd` always sees a TMDB-result-shaped item, same as the search tab.
    onAdd(tab === 'history' ? { ...item, id: item.tmdb_id } : item);
    onClose();
  };

  return (
    <ResponsiveDialog title={title} onClose={onClose} tall contentClassName="responsive-dialog-content--flush">
      <div className="responsive-dialog-picker">
        <div style={{ padding: '0 1rem 0.5rem', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <button className={`sub-tab-btn${tab === 'history' ? ' active' : ''}`} onClick={() => { setTab('history'); setQuery(''); }}>From history</button>
            <button className={`sub-tab-btn${tab === 'search' ? ' active' : ''}`} onClick={() => setTab('search')}>Search all</button>
          </div>
          <SearchField
            placeholder={tab === 'history' ? 'Filter your history…' : 'Search movies & TV…'}
            value={query}
            onChange={setQuery}
            autoFocus
          />
        </div>
        <div className="responsive-dialog-scroll">
          {searching && <div className="loading-state" style={{ minHeight: 80 }}><PlotLoader size="sm" /></div>}
          {tab === 'history' && historyFiltered.map(entry => (
            <ModalResultRow key={entry.id} item={entry} onSelect={handleSelect} />
          ))}
          {tab === 'history' && !historyFiltered.length && !searching && (
            <EmptyState body="Nothing in your history yet" />
          )}
          {tab === 'search' && results.map(item => (
            <ModalResultRow key={item.id} item={item} onSelect={handleSelect} />
          ))}
          {tab === 'search' && !results.length && !searching && query.trim() && (
            <EmptyState body="No results found" />
          )}
          {tab === 'search' && !query.trim() && (
            <EmptyState body="Start typing to search" />
          )}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

/* ── Create list sheet ── */
/* The smart list shortcut that used to sit in this dialog is gone: the New
   list menu already offers the three kinds, and a dialog about one kind
   should not start another (design audit, pick 4.2 B). */
export function CreateListModal({ lists, onConfirm, onClose, onLimit }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const duplicateList = findDuplicateCustomList(lists, name);

  const handleSubmit = async () => {
    if (!name.trim() || isSubmitting) return;
    if (duplicateList) {
      setError(`"${duplicateList.name}" already exists.`);
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const created = await onConfirm(name);
      if (!created) {
        setError(MEDIA.couldNotCreateList);
      }
    } catch (failure) {
      if (onLimit && isCustomListLimitError(failure)) { onLimit(); return; }
      setError(customListCreationError(failure, MEDIA.couldNotCreateList));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ResponsiveDialog title="New list" onClose={onClose} size="compact"
      footer={<DialogActions busy={isSubmitting} error={error}
        primary={{ label: isSubmitting ? 'Creating…' : 'Create list', onClick: handleSubmit, disabled: !name.trim() }} />}>
      <div style={{ padding: '1.25rem' }}>
        <label htmlFor="new-list-name" style={{ display: 'block', fontWeight: 600, fontSize: '0.8rem', marginBottom: '0.45rem' }}>
          List name
        </label>
        <input
          id="new-list-name"
          type="text"
          placeholder="List name…"
          value={name}
          disabled={isSubmitting}
          onChange={e => {
            setName(e.target.value);
            if (error) setError('');
          }}
          autoFocus
          onKeyDown={e => e.key === 'Enter' && name.trim() && !isSubmitting && handleSubmit()}
          style={{
            width: '100%', padding: '0.7rem 0.8rem',
            border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
            background: 'var(--bg)', color: 'var(--text-primary)',
            fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box',
          }}
        />
      </div>
    </ResponsiveDialog>
  );
}

/* ── Shared section chrome ── */

export function ListSection({ title, subtitle, headerRight, children }) {
  // My Lists wraps its sections in a fold; nowhere else does.
  const fold = useContext(SectionFoldContext);
  if (!fold) {
    return (
      <section className="discover-section">
        <DiscoverSectionHeader title={title} subtitle={subtitle} headerRight={headerRight} />
        {children}
      </section>
    );
  }
  const heading = (
    <button type="button" className="section-fold-btn" aria-expanded={!fold.collapsed} title={fold.hint} onClick={fold.onToggle}>
      <span>{title}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="6,9 12,15 18,9" /></svg>
    </button>
  );
  return (
    <section className={`discover-section${fold.collapsed ? ' is-collapsed' : ''}`}>
      <DiscoverSectionHeader title={heading} subtitle={fold.collapsed ? null : subtitle} headerRight={fold.collapsed ? null : headerRight} />
      {!fold.collapsed && children}
    </section>
  );
}

/* The dashed "new" tile: a list cover's shape with a plus, where a section
   offers to start something. An empty section shows it alone, so the offer is
   the first thing there rather than a line of grey text. */
export function NewTile({ label, note, onClick }) {
  return (
    <button type="button" className="list-cover list-cover--new interactive-surface" onClick={onClick} aria-label={label}>
      <span className="list-cover-art list-cover-art--dashed"><PlusIcon /></span>
      <span className="list-cover-label">
        <span className="list-cover-name list-cover-name--muted">{label}</span>
        {note && <span className="list-cover-count">{note}</span>}
      </span>
    </button>
  );
}

/* A quiet one-liner where a list has nothing in it yet. The old empty states
   were centred blocks a hundred pixels tall; a list with nothing in it should
   not take more room than a list with something in it. */
export function Empty({ children, onAdd, addLabel }) {
  return (
    <p className="mylists-empty">
      {children}
      {onAdd && (
        <button className="mylists-empty-add" type="button" aria-label={addLabel} title={addLabel} onClick={onAdd}>
          <PlusIcon />
        </button>
      )}
    </p>
  );
}

export function HeaderIconButton({ label, onClick, danger = false, success = false, children }) {
  return (
    <button
      className={`date-group-action-btn date-group-action-btn--plain${success ? ' date-group-action-btn--success' : ''}`}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={danger ? { color: 'var(--danger)' } : undefined}
    >
      {children}
    </button>
  );
}

/* The kebab that starts selecting, or the trash + Done pair while selecting. */
export function SelectControls({ selection, hasItems, menuLabel, deleteLabel, onDelete, extraItems = [] }) {
  const { editMode, selected, start, exit } = selection;
  if (editMode) {
    return (
      <>
        {selected.size > 0 && (
          <HeaderIconButton label={`${deleteLabel} ${selected.size} selected`} onClick={onDelete} danger>
            <TrashIcon />
          </HeaderIconButton>
        )}
        <HeaderIconButton label="Done selecting" onClick={exit} success>
          <TickIcon />
        </HeaderIconButton>
      </>
    );
  }
  const items = [...(hasItems ? [{ label: COMMON.select, onClick: start }] : []), ...extraItems];
  if (items.length === 0) return null;
  return <KebabMenu ariaLabel={menuLabel} items={items} />;
}

/** Sort menu label for each Watching order. */
const watchingSortLabel = (sort) => (sort === 'title' ? CUSTOM_LISTS.titleAscending : CUSTOM_LISTS.watchingSort[sort]);

/** The viewer's Watching order, kept in this browser (there is no server prefs row for it). */
function useStoredWatchingSort(userId) {
  const key = watchingSortKey(userId);
  const [stored, setStored] = useState(() => ({ key, sort: readWatchingSort(key) }));
  const sort = stored.key === key ? stored.sort : readWatchingSort(key);
  const choose = (next) => {
    setStored({ key, sort: next });
    try { localStorage.setItem(key, next); } catch { /* storage unavailable */ }
  };
  return [sort, choose];
}

function readWatchingSort(key) {
  try { return parseWatchingSort(localStorage.getItem(key)); }
  catch { return DEFAULT_WATCHING_SORT; }
}

/* ── Watching ── */
export function WatchingSection({ watching, hidden, Frame = ListSection }) {
  const { openPanel, openSearch, user } = useApp();
  const art = useUserArtwork();
  const [sort, setSort] = useStoredWatchingSort(user?.id);
  // The hook's rows are already last watched first and re-sorted after a tick.
  const items = useWatchingSort(watching.items || [], sort);
  const selection = useSelection();

  // Episode count for each show's current season, keyed by tmdb_id: the
  // denominator for the progress bar. It isn't stored on the row, so pull it
  // from TMDB via the hook's ref-cached fetchSeason (one network call per
  // show/season for the whole session; re-runs only when the list or a
  // current-season changes).
  const [epCounts, setEpCounts] = useState({});
  const seasonKey = items.map(i => `${i.tmdb_id}:${i.current_season}`).join(',');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(items.map(async (item) => {
        const season = await watching.fetchSeason(item.tmdb_id, item.current_season);
        return [item.tmdb_id, season?.episodes?.length || 0];
      }));
      if (!cancelled) setEpCounts(Object.fromEntries(entries));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on seasonKey; `watching`/`items` identity churns each render
  }, [seasonKey]);

  if (hidden) return null;

  // One undo for the whole selection, offered once every stop has landed.
  const stopSelected = async () => {
    const ids = [...selection.selected];
    const batch = createUndoBatch({ action: UNDO_ACTIONS.WATCHING_STOP });
    selection.exit();
    await Promise.all(ids.map(tmdbId => watching.stopWatching(tmdbId, { undo: batch })));
    batch.offer();
  };

  return (
    <Frame
      title="Watching"
      headerRight={
        <SelectControls
          selection={selection}
          hasItems={items.length > 0}
          menuLabel="Watching options"
          deleteLabel={MEDIA.stopWatching}
          onDelete={stopSelected}
          extraItems={items.length > 1 ? WATCHING_SORTS.map(option => ({
            label: watchingSortLabel(option),
            checked: sort === option,
            onClick: () => setSort(option),
          })) : []}
        />
      }
    >
      {items.length === 0 ? (
        <div className="list-covers">
          <NewTile label={CUSTOM_LISTS.watchingEmptyTile} note={CUSTOM_LISTS.watchingEmptyNote} onClick={openSearch} />
        </div>
      ) : (
        <CardGrid>
          {items.map(item => {
            // Episodes in the current season (fetched above; total_episodes on
            // the row is a legacy fallback). Only draw the bar once the
            // denominator is known.
            const total  = epCounts[item.tmdb_id] || item.total_episodes || 0;
            const pct    = total ? Math.min(100, Math.round((item.current_episode / total) * 100)) : null;
            // One episode format app-wide: "S1 · E3", the same as Home.
            const ep     = `S${item.current_season} · E${item.current_episode}`;
            const meta   = total ? `${ep} of ${total}` : ep;
            return (
              <ListCard
                key={item.tmdb_id}
                title={item.title}
                img={shownPoster(art, item)}
                meta={meta}
                progress={pct}
                onOpen={() => openPanel(item.tmdb_id, 'tv')}
                editMode={selection.editMode}
                selected={selection.selected.has(item.tmdb_id)}
                onToggleSelect={() => selection.toggle(item.tmdb_id)}
              />
            );
          })}
        </CardGrid>
      )}
    </Frame>
  );
}

/* ── Want to Watch ── */
function wantMeta(item) {
  const parts = [item.media_type === 'tv' ? MEDIA.series : MEDIA.movie];
  const release = releaseCountdown(item.release_date);
  // "Released" is the normal case; only an upcoming date is worth a word.
  if (release && release.stage !== 'past') parts.push(release.label);
  const streaming = releaseCountdown(item.streaming_date);
  if (streaming && streaming.stage !== 'past') parts.push(MEDIA.streamingWhen(streaming.phrase));
  return parts.join(' · ');
}

export function ListPageRow({ item, title, meta, open, selection, note, watchStatus = null }) {
  const art = useUserArtwork();
  const poster = shownPoster(art, item);
  return (
    <div className={`list-page-row${isFinishedStatus(watchStatus) ? ' list-page-row--finished' : ''}`}>
      <button type="button" className="list-page-row-poster" onClick={open} aria-label={title} aria-pressed={selection.editMode ? selection.selected.has(item.tmdb_id) : undefined}>{poster && <img src={poster} alt="" loading="lazy" />}</button>
      <div className="list-page-row-copy">
        <button type="button" className="list-page-row-title" onClick={open} aria-pressed={selection.editMode ? selection.selected.has(item.tmdb_id) : undefined}>{title}</button>
        <div className="list-page-row-meta">{meta}</div>
        {note}
      </div>
      <WatchStatusChip status={watchStatus} />
      {selection.editMode && <SelectCircle variant="row" selected={selection.selected.has(item.tmdb_id)} onClick={open} label={`Select ${title}`} />}
    </div>
  );
}

/* Add one selected title to another list through the ordinary add path.
   A saved row's own `id` is its uuid, and addItem reads `id` before
   `tmdb_id` (tmdbIdFromItem), so hand it the TMDB id. */
function addSelectedTo(customLists, listId, items, tmdbId) {
  const item = items.find(i => i.tmdb_id === tmdbId);
  return item ? customLists.addItem(listId, { ...item, id: item.tmdb_id }) : Promise.resolve(null);
}

export function WantToWatchSection({ items, count = items.length, narrowed, Frame = ListSection, pageLayout = false, historyEntries = [] }) {
  const { openPanel, watchlist, watching, privateNotes, favorites, profile, customLists } = useApp();
  const art = useUserArtwork();
  const fw = favoriteWords(profile?.region);
  const selection = useListSelection();
  const [showAdd, setShowAdd] = useState(false);

  if (narrowed && items.length === 0) return null;

  const removeSelected = async () => {
    const ids = [...selection.selected];
    const batch = createUndoBatch({ action: UNDO_ACTIONS.WATCHLIST_REMOVE });
    selection.exit();
    await Promise.all(ids.map(tmdbId => watchlist.removeFromList(tmdbId, { undo: batch })));
    batch.offer();
  };

  return (
    <Frame
      title={CUSTOM_LISTS.wantToWatch}
      count={count}
      selectToggle={pageLayout && (items.length > 0 || selection.editMode) ? <SelectToggle active={selection.editMode} onToggle={selection.editMode ? selection.finish : selection.start} buttonRef={selection.bindToggle} /> : null}
      headerRight={
        <>
          {pageLayout && (
            <HeaderIconButton label={MEDIA.saveToWatchlist} onClick={() => setShowAdd(true)}>
              <PlusIcon />
            </HeaderIconButton>
          )}
          {/* On the list page the toolbar's Select button and the bar below
              replace the kebab and the trash / Done pair. */}
          {!pageLayout && (
            <SelectControls
              selection={selection}
              hasItems={items.length > 0}
              menuLabel="Watchlist options"
              deleteLabel="Remove"
              onDelete={removeSelected}
            />
          )}
        </>
      }
    >
      {items.length === 0 ? (
        <Empty>Nothing saved yet. Tap the bookmark on any title to save it here.</Empty>
      ) : (
        <div className={pageLayout ? 'list-page-items' : ''}>
          {pageLayout && <CardGrid>{items.map(item => {
            const title = item.title || item.name || MEDIA.unknown;
            const type = item.media_type || 'movie';
            return <ListCard key={`${type}:${item.tmdb_id}`} title={title} img={shownPoster(art, item)} meta={wantMeta(item)} {...cardState(item, historyEntries, privateNotes, watching?.items)} {...cardActions(item, favorites, watchlist, fw)} onOpen={() => openPanel(item.tmdb_id, type)} editMode={selection.editMode} selected={selection.selected.has(item.tmdb_id)} onToggleSelect={() => selection.toggle(item.tmdb_id)} />;
          })}</CardGrid>}
          <div className="private-watchlist">
            {items.map(item => {
            const title = item.title || item.name || MEDIA.unknown;
            const type = item.media_type || 'movie';
            const poster = shownPoster(art, item);
            const open = () => selection.editMode ? selection.toggle(item.tmdb_id) : openPanel(item.tmdb_id, type);
            return pageLayout ? (
              <ListPageRow key={`${type}:${item.tmdb_id}`} item={item} title={title} meta={wantMeta(item)} open={open} selection={selection} watchStatus={listWatchStatus(item, historyEntries, watching?.items)} note={!selection.editMode && <PrivateNote id={item.tmdb_id} type={type} title={title} />} />
            ) : (
              <div className="private-watchlist-row" key={`${type}:${item.tmdb_id}`}>
                <button type="button" className="private-watchlist-poster" onClick={open} aria-label={title}>
                  {poster && <img src={poster} alt="" loading="lazy" />}
                </button>
                <div className="private-watchlist-body">
                  <button type="button" className="private-watchlist-title" onClick={open}>{title}</button>
                  <div className="mylists-card-meta">{wantMeta(item)}</div>
                  {!selection.editMode && <PrivateNote id={item.tmdb_id} type={type} title={title} />}
                </div>
                {selection.editMode && <SelectCircle selected={selection.selected.has(item.tmdb_id)} onClick={open} label={`Select ${title}`} />}
              </div>
            );
          })}
          </div>
        </div>
      )}
      {pageLayout && selection.editMode && (
        <SelectionBar
          selection={selection}
          ids={selectableIds(items)}
          kind={LIST_SELECTION_KINDS.WATCHLIST}
          removeOne={(tmdbId, batch) => watchlist.removeFromList(tmdbId, { undo: batch })}
          undoAction={UNDO_ACTIONS.WATCHLIST_REMOVE}
          lists={customLists?.lists}
          addOne={customLists ? (listId, tmdbId) => addSelectedTo(customLists, listId, items, tmdbId) : undefined}
        />
      )}
      {showAdd && (
        <AddToFavoritesModal title={MEDIA.saveToWatchlist} onAdd={(item) => watchlist.addToList(item)} onClose={() => setShowAdd(false)} />
      )}
    </Frame>
  );
}

/* ── Favourites ── */
export function FavoritesSection({ favorites: favsHook, visibleItems, count, typeFilters, genreFilters = [], narrowed, Frame = ListSection, pageLayout = false, historyEntries = [] }) {
  const { openPanel, profile, watchlist, watching, privateNotes } = useApp();
  const art = useUserArtwork();
  const fw = favoriteWords(profile?.region);
  const [showAdd, setShowAdd] = useState(false);
  const selection = useSelection();
  const { favorites, isFavorite, toggleFavorite } = favsHook;

  const visible = visibleItems ?? filterByTypeAndGenre(favorites, typeFilters, genreFilters);
  if (narrowed && visible.length === 0) return null;

  const deleteSelected = async () => {
    const items = [...selection.selected].map(tmdbId => favorites.find(f => f.tmdb_id === tmdbId)).filter(Boolean);
    // One undo for the whole selection, as Want to Watch and custom lists do.
    // Without the batch each removal offered its own undo and replaced the last.
    const batch = createUndoBatch({ action: UNDO_ACTIONS.FAVOURITE_REMOVE });
    selection.exit();
    // toggleFavorite resolves the id via tmdbIdFromItem, which reads `id`
    // before `tmdb_id`: right for a TMDB result, wrong for a row out of
    // user_favourites whose `id` is the row's uuid. Hand it the tmdb id.
    await Promise.all(items.map(item => toggleFavorite({ ...item, id: item.tmdb_id }, { undo: batch })));
    batch.offer();
  };

  return (
    <Frame
      title={fw.plural}
      count={count ?? favorites.length}
      headerRight={
        <>
          <HeaderIconButton label={`Add ${fw.nounLower}`} onClick={() => setShowAdd(true)}>
            <PlusIcon />
          </HeaderIconButton>
          <SelectControls
            selection={selection}
            hasItems={visible.length > 0}
            menuLabel={`${fw.plural} options`}
            deleteLabel="Remove"
            onDelete={deleteSelected}
          />
        </>
      }
    >
      {favorites.length === 0 ? (
        <Empty>Heart anything to add it here.</Empty>
      ) : (
        <div className={pageLayout ? 'list-page-items' : ''}>
        <CardGrid>
          {visible.map(item => {
            const title = item.title || MEDIA.unknown;
            return (
              <ListCard
                key={item.id}
                title={title}
                img={shownPoster(art, item)}
                meta={item.media_type === 'tv' ? MEDIA.series : MEDIA.movie}
                {...(pageLayout ? cardState(item, historyEntries, privateNotes, watching?.items) : {})}
                {...(pageLayout ? cardActions(item, favsHook, watchlist, fw) : {})}
                onOpen={() => openPanel(item.tmdb_id, item.media_type)}
                editMode={selection.editMode}
                selected={selection.selected.has(item.tmdb_id)}
                onToggleSelect={() => selection.toggle(item.tmdb_id)}
              />
            );
          })}
        </CardGrid>
        {pageLayout && <div className="list-page-rows">{visible.map(item => {
          const title = item.title || MEDIA.unknown;
          const open = () => selection.editMode ? selection.toggle(item.tmdb_id) : openPanel(item.tmdb_id, item.media_type);
          return <ListPageRow key={`row:${item.id}`} item={item} title={title} meta={item.media_type === 'tv' ? MEDIA.series : MEDIA.movie} open={open} selection={selection} watchStatus={listWatchStatus(item, historyEntries, watching?.items)} />;
        })}</div>}
        </div>
      )}

      {showAdd && (
        <AddToFavoritesModal
          title={`Add to ${fw.plural}`}
          onAdd={(item) => {
            if (!isFavorite(item.id || item.tmdb_id)) toggleFavorite(item);
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </Frame>
  );
}


/* ── One custom list, as a page: grid plus rename / public / share / delete ──
   A shared list (PLO-525, Savannah's picks of 2 Oct 2026) adds B5's layout:
   the people panel with A5's header merged into it at the top of the left
   column, an Added by line on every title, Watch together beside Add a title,
   and on a phone A8's people line, which opens who added what. */
export function CustomListSection({ list, visibleItems, count, customLists, typeFilters, genreFilters = [], narrowed, share, shareCopied = false, onDeleted, Frame = ListSection, pageLayout = false, historyEntries = [] }) {
  const { openPanel, favorites, watchlist, watching, privateNotes, profile, user } = useApp();
  const art = useUserArtwork();
  const navigate = useNavigate();
  const fw = favoriteWords(profile?.region);
  const { renameList, setListVisibility, addItem, removeItem, deleteList, leaveList } = customLists;
  const visibility = listVisibility(list);
  const shareable = isListShareable(visibility, profile?.is_public);
  const isOwner = list.role !== 'member';
  const shared = SHOW_SHARED_LISTS && (!isOwner || list.people?.length > 0);
  const others = (list.people || []).filter(p => p.user_id !== user?.id);
  const [inviting, setInviting] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [addedBy, setAddedBy] = useState(/** @type {string | null} */ (null));
  const [peopleOpen, setPeopleOpen] = useState(false);
  const selection = useListSelection();
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(list.name);
  const [showAdd, setShowAdd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const allItems = list.items || [];
  const members = shared ? listMembers(list, user?.id) : [];
  const ownerId = list.user_id || listOwner(list)?.user_id;
  const filtered = visibleItems ?? filterByTypeAndGenre(allItems, typeFilters, genreFilters);
  const visible = shared ? filterByAddedBy(filtered, addedBy, ownerId) : filtered;
  const watchTogetherPath = shared && SHOW_WATCH_TOGETHER ? watchTogetherPathFor(members) : null;
  const P = COLLABORATIVE_LISTS.page;

  const submitRename = async () => {
    if (!renameValue.trim()) return;
    const ok = await renameList(list.id, renameValue);
    if (ok) setRenaming(false);
  };
  const removeSelected = async () => {
    const ids = [...selection.selected];
    const batch = createUndoBatch({ action: UNDO_ACTIONS.LIST_ITEM_REMOVE });
    selection.exit();
    await Promise.all(ids.map(tmdbId => removeItem(list.id, tmdbId, { undo: batch })));
    batch.offer({ meta: { listName: list.name } });
  };
  // Shared lists: members can rename, add people and leave; only the owner
  // can change visibility or delete (docs/design/watch-together/README.md).
  const menuItems = [
    { label: 'Rename', onClick: () => { setRenameValue(list.name); setRenaming(true); } },
    // Owners invite (any of their lists can become collaborative); members add people.
    ...(SHOW_WATCH_TOGETHER ? [{ label: isOwner ? COLLABORATIVE_LISTS.invite : WATCH_TOGETHER.sharedList.addPeople, onClick: () => setInviting(true) }]
      : shared ? [{ label: COLLABORATIVE_LISTS.addPeoplePaused, disabled: true }] : []),
    // Only the creator sets visibility, shares or deletes; members can leave.
    ...(isOwner ? LIST_VISIBILITIES.map(v => ({
      label: PROFILE_PRIVACY.listVisibility[v], hint: PROFILE_PRIVACY.listVisibilityHint[v],
      checked: v === visibility, onClick: () => { if (v !== visibility) setListVisibility(list.id, v); },
    })) : []),
    ...(isOwner && shareable && share ? [{ label: 'Share link', onClick: () => share(list) }] : []),
    isOwner
      ? { label: 'Delete list', onClick: () => setConfirmDelete(true), danger: true }
      : { label: WATCH_TOGETHER.sharedList.leave, onClick: () => setConfirmLeave(true), danger: true },
  ];
  // On a shared list each title says who added it. added_by is null for titles
  // the owner added before the list was shared, so those fall back to the owner.
  const adder = (item) => {
    const by = addedById(item, ownerId);
    return members.find(m => m.user_id === by) || (list.people || []).find(p => p.user_id === by) || null;
  };
  const addedByLabel = (item) => {
    if (!shared) return null;
    const by = addedById(item, ownerId);
    if (by === user?.id) return WATCH_TOGETHER.sharedList.addedByYou;
    const person = adder(item);
    return person ? WATCH_TOGETHER.sharedList.addedBy(personName(person)) : null;
  };
  const kindOf = (item) => (item.media_type === 'tv' ? MEDIA.series : MEDIA.movie);
  // The grid on a shared list reads like A5: title, then who added it.
  const cardMeta = (item) => {
    const by = addedByLabel(item);
    if (shared && by) return by;
    return kindOf(item);
  };
  // The rows read like B5: kind, then a byline with the adder's avatar.
  const rowByline = (item) => {
    const by = addedByLabel(item);
    if (!by) return null;
    return (
      <div className="cl-byline">
        <PersonAvatar person={adder(item) || {}} size="xs" />
        <span>{P.addedAgo(by, item.added_at ? relativeTime(item.added_at, undefined, profile?.region) : '')}</span>
      </div>
    );
  };
  const ownerPerson = listOwner(list);
  const subtitle = shared
    ? (isOwner ? P.sharedByYou : ownerPerson ? P.sharedBy(personName(ownerPerson)) : WATCH_TOGETHER.sharedList.sharedWith(others.map(personName).join(', ')))
    : visibility === 'private' ? undefined : PROFILE_PRIVACY.listVisibility[visibility];
  const inviteLabel = SHOW_WATCH_TOGETHER ? (isOwner ? COLLABORATIVE_LISTS.invite : WATCH_TOGETHER.sharedList.addPeople) : null;
  const goWatchTogether = watchTogetherPath ? () => navigate(watchTogetherPath) : null;
  const filteredPerson = addedBy ? members.find(m => m.user_id === addedBy) : null;

  const sharedProps = shared && pageLayout ? {
    shared: true,
    sidePanel: (
      <ListPeoplePanel members={members} total={allItems.length} filter={addedBy} onFilter={setAddedBy}
        onInvite={() => setInviting(true)} inviteLabel={inviteLabel} />
    ),
    headerActions: (
      <>
        {goWatchTogether && <button type="button" className="btn btn-secondary btn-sm" onClick={goWatchTogether}><SofaIcon />{WATCH_TOGETHER.navLabel}</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}><PlusSmallIcon />{P.addTitle}</button>
      </>
    ),
    lead: <ListPeopleLine members={members} total={allItems.length} onOpen={() => setPeopleOpen(true)} />,
    onAdd: () => setShowAdd(true),
  } : {};

  return (
    <Frame
      title={list.name}
      progress={listProgress(allItems, historyEntries, watching?.items)}
      count={count ?? allItems.length}
      subtitle={subtitle}
      {...sharedProps}
      headerRight={
        <>
          {shareable && share && <button type="button" className="btn btn-ghost btn-sm" onClick={() => share(list)}>{shareCopied ? COMMON.copied : COMMON.share}</button>}
          {!sharedProps.shared && (
            <HeaderIconButton label={`Add item to ${list.name}`} onClick={() => setShowAdd(true)}>
              <PlusIcon />
            </HeaderIconButton>
          )}
          {pageLayout ? (
            // The toolbar's Select button and the bar below take selecting
            // over on the page, so the kebab keeps only the list's own options.
            <KebabMenu ariaLabel={`Open options for ${list.name}`} items={menuItems} />
          ) : (
            <SelectControls
              selection={selection}
              hasItems={visible.length > 0}
              menuLabel={`Open options for ${list.name}`}
              deleteLabel="Remove"
              onDelete={removeSelected}
              extraItems={menuItems}
            />
          )}
        </>
      }
      selectToggle={pageLayout && (visible.length > 0 || selection.editMode) ? <SelectToggle active={selection.editMode} onToggle={selection.editMode ? selection.finish : selection.start} buttonRef={selection.bindToggle} /> : null}
    >
      {renaming && (
        <div className="mylists-rename">
          <input
            type="text"
            value={renameValue}
            onChange={e => setRenameValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') submitRename(); if (e.key === 'Escape') setRenaming(false); }}
            autoFocus
            aria-label={`Rename ${list.name}`}
          />
          <button className="btn btn-primary btn-xs" onClick={submitRename}>{COMMON.save}</button>
          <button className="btn btn-ghost btn-xs" onClick={() => setRenaming(false)}>{COMMON.cancel}</button>
        </div>
      )}

      {allItems.length === 0 ? (
        <Empty onAdd={() => setShowAdd(true)} addLabel={`Add item to ${list.name}`}>No items yet.</Empty>
      ) : filteredPerson && visible.length === 0 && filtered.length > 0 ? (
        <Empty>{P.noneByPerson(filteredPerson.isYou ? P.you : personName(filteredPerson))}</Empty>
      ) : (narrowed || addedBy) && visible.length === 0 ? (
        <Empty>{CUSTOM_LISTS.noMatch}</Empty>
      ) : (
        <div className={pageLayout ? 'list-page-items' : ''}>
        <CardGrid>
          {visible.map(item => {
            const title = item.title || MEDIA.unknown;
            return (
              <ListCard
                key={item.id}
                title={title}
                img={shownPoster(art, item)}
                meta={cardMeta(item)}
                {...(pageLayout ? cardState(item, historyEntries, privateNotes, watching?.items) : {})}
                {...(pageLayout ? cardActions(item, favorites, watchlist, fw) : {})}
                onOpen={() => openPanel(item.tmdb_id, item.media_type)}
                editMode={selection.editMode}
                selected={selection.selected.has(item.tmdb_id)}
                onToggleSelect={() => selection.toggle(item.tmdb_id)}
              />
            );
          })}
        </CardGrid>
        {pageLayout && <div className="list-page-rows">{visible.map(item => {
          const title = item.title || MEDIA.unknown;
          const open = () => selection.editMode ? selection.toggle(item.tmdb_id) : openPanel(item.tmdb_id, item.media_type);
          return <ListPageRow key={`row:${item.id}`} item={item} title={title} meta={shared ? kindOf(item) : cardMeta(item)} open={open} selection={selection} watchStatus={listWatchStatus(item, historyEntries, watching?.items)} note={shared ? rowByline(item) : null} />;
        })}</div>}
        </div>
      )}

      {pageLayout && selection.editMode && (
        <SelectionBar
          selection={selection}
          ids={selectableIds(visible)}
          kind={listSelectionKind({ list, userId: user?.id }) ?? LIST_SELECTION_KINDS.CUSTOM}
          removeOne={(tmdbId, batch) => removeItem(list.id, tmdbId, { undo: batch })}
          undoAction={UNDO_ACTIONS.LIST_ITEM_REMOVE}
          undoMeta={{ listName: list.name }}
          lists={customLists.lists}
          currentListId={list.id}
          addOne={(listId, tmdbId) => addSelectedTo(customLists, listId, visible, tmdbId)}
        />
      )}
      {showAdd && (
        <AddToFavoritesModal title="Add to List" onAdd={(item) => addItem(list.id, item)} onClose={() => setShowAdd(false)} />
      )}
      {inviting && <InvitePeopleFlow list={list} onClose={() => setInviting(false)} />}
      {peopleOpen && (
        <ListPeopleSheet
          members={members}
          onInvite={SHOW_WATCH_TOGETHER ? () => { setPeopleOpen(false); setInviting(true); } : null}
          onWatchTogether={goWatchTogether}
          onClose={() => setPeopleOpen(false)}
        />
      )}
      {confirmLeave && (
        <ConfirmModal
          title={WATCH_TOGETHER.sharedList.leaveTitle(list.name)}
          message={WATCH_TOGETHER.sharedList.leaveBody}
          confirmLabel={WATCH_TOGETHER.sharedList.leave}
          danger
          onConfirm={async () => { await leaveList(list.id); onDeleted?.(); }}
          onClose={() => setConfirmLeave(false)}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          title={`Delete "${list.name}"?`}
          message={allItems.length > 0
            ? `This list has ${allItems.length} title${allItems.length === 1 ? '' : 's'}. This can't be undone.`
            : "This can't be undone."}
          confirmLabel="Delete list"
          danger
          onConfirm={async () => { await deleteList(list.id); onDeleted?.(); }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </Frame>
  );
}

/* ── Top 5: one equal slot per rank behind a Movies / TV switch ──
   Every rank carries a numeral cut out of its poster's corner. Five slots is
   a list people finish, where ten was mostly dashed boxes. Edit mode supports
   dragging between ranks, with arrow controls as a precise fallback. */
export function TopFiveSection({ topLists, Frame = ListSection }) {
  const { openPanel } = useApp();
  const art = useUserArtwork();
  const [listType,   setListType]   = useState('movies');
  const [editMode,   setEditMode]   = useState(null);
  const [addingRank, setAddingRank] = useState(null);
  const [draggedRank, setDraggedRank] = useState(null);
  const [dragOverRank, setDragOverRank] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const dragging = useRef(false);

  const items   = (topLists.lists[listType] || []).filter(i => i.rank <= TOP_LIST_SIZE);
  const maxRank = items.reduce((max, i) => Math.max(max, i.rank), 0);
  const slots   = Array.from({ length: TOP_LIST_SIZE }, (_, i) => i + 1);
  const typeLabel = listType === 'movies' ? 'movie' : 'TV show';
  const reordering = editMode === 'reorder';
  const selecting = editMode === 'select';

  const toggleSelected = (tmdbId) => setSelected(current => {
    const next = new Set(current);
    if (next.has(tmdbId)) next.delete(tmdbId); else next.add(tmdbId);
    return next;
  });
  const finishEditing = () => {
    setEditMode(null);
    setSelected(new Set());
  };
  const removeSelected = async () => {
    await Promise.all([...selected].map(tmdbId => topLists.removeSlot(listType, tmdbId)));
    finishEditing();
  };

  const dragTargetProps = (rank) => !reordering ? {} : {
    onDragOver: (event) => { event.preventDefault(); setDragOverRank(rank); },
    onDragLeave: () => setDragOverRank(current => current === rank ? null : current),
    onDrop: async (event) => {
      event.preventDefault();
      if (draggedRank != null && draggedRank !== rank) await topLists.moveToRank(listType, draggedRank, rank);
      setDraggedRank(null);
      setDragOverRank(null);
    },
  };

  const slot = (rank) => {
    const item = items.find(i => i.rank === rank);
    const cls  = 'top5-slot';
    if (!item) {
      return (
        <div key={rank} className={`${cls}${dragOverRank === rank ? ' drag-over' : ''}`} {...dragTargetProps(rank)}>
          <span className="rank-cut-frame">
            <button
              type="button"
              className="top5-slot--empty interactive-surface"
              onClick={() => setAddingRank(rank)}
              aria-label={`Add your #${rank} ${typeLabel}`}
            >
              <PlusIcon />
              <span className="top5-hint">{rank === 1 ? CUSTOM_LISTS.topPickPrompt : CUSTOM_LISTS.topAddPrompt}</span>
            </button>
            <span className="rank-cut">{rank}</span>
          </span>
        </div>
      );
    }
    const img = shownPoster(art, item);
    return (
      <div
        key={rank}
        className={`${cls}${reordering ? ' draggable' : ''}${draggedRank === rank ? ' dragging' : ''}${dragOverRank === rank ? ' drag-over' : ''}`}
        draggable={reordering}
        onDragStart={(event) => {
          dragging.current = true;
          setDraggedRank(rank);
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(rank));
        }}
        onDragEnd={() => {
          setDraggedRank(null);
          setDragOverRank(null);
          window.setTimeout(() => { dragging.current = false; }, 0);
        }}
        {...dragTargetProps(rank)}
      >
        <button
          type="button"
          className="top5-hit interactive-surface"
          onClick={() => {
            if (dragging.current) return;
            if (selecting) toggleSelected(item.tmdb_id);
            else if (!reordering) openPanel(item.tmdb_id, item.media_type);
          }}
          aria-label={selecting ? `${selected.has(item.tmdb_id) ? 'Deselect' : 'Select'} ${item.title}` : reordering ? `Reorder ${item.title}` : `View details for ${item.title}`}
          aria-pressed={selecting ? selected.has(item.tmdb_id) : undefined}
        >
          <span className="rank-cut-frame">
            <span className="top5-poster">
              {img ? <img src={img} alt="" loading="lazy" /> : <span className="mylists-card-placeholder">{item.title}</span>}
            </span>
            <span className="rank-cut">{rank}</span>
          </span>
          <span className="top5-title">{item.title}</span>
        </button>
        {selecting && (
          <SelectCircle
            selected={selected.has(item.tmdb_id)}
            onClick={(event) => { event.stopPropagation(); toggleSelected(item.tmdb_id); }}
            label={`${selected.has(item.tmdb_id) ? 'Deselect' : 'Select'} ${item.title}`}
          />
        )}
        {reordering && (
          <div className="mylists-top10-controls">
            <button className="top5-reorder-btn" type="button" disabled={rank === 1} onClick={() => topLists.moveUp(listType, rank)} aria-label={`Move ${item.title} up one place`}>‹</button>
            <button className="top5-reorder-btn" type="button" disabled={rank >= maxRank} onClick={() => topLists.moveDown(listType, rank)} aria-label={`Move ${item.title} down one place`}>›</button>
          </div>
        )}
      </div>
    );
  };

  const typeSwitch = (
    <div className="discover-plat-switch" role="tablist" aria-label="Top 5 list">
      {[{ id: 'movies', label: MEDIA.movies }, { id: 'tv', label: MEDIA.tv }].map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === listType}
          className={`discover-plat-switch-btn${t.id === listType ? ' active' : ''}`}
          onClick={() => { setListType(t.id); finishEditing(); }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
  const actions = items.length > 0 && (
    editMode
      ? (
        <>
          {selecting && selected.size > 0 && (
            <HeaderIconButton label={`Remove ${selected.size} selected`} onClick={removeSelected} danger>
              <TrashIcon />
            </HeaderIconButton>
          )}
          <HeaderIconButton label="Done editing" onClick={finishEditing} success>
            <TickIcon />
          </HeaderIconButton>
        </>
      )
      : <KebabMenu ariaLabel="Top 5 options" items={[
        { label: 'Reorder', onClick: () => setEditMode('reorder') },
        { label: COMMON.select, onClick: () => setEditMode('select') },
      ]} />
  );

  return (
    <Frame title="Top 5" headerRight={<>{typeSwitch}{actions}</>}>
      <div className="top5">
        {slot(1)}
        <div className="top5-rest">{slots.slice(1).map(slot)}</div>
      </div>
      {addingRank && (
        <AddToRankModal
          listType={listType}
          rank={addingRank}
          onAdd={(item) => topLists.setSlot(listType, addingRank, item)}
          onClose={() => setAddingRank(null)}
        />
      )}
    </Frame>
  );
}
