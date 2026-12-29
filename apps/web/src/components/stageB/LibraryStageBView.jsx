// Library (Figma "Proposal / Library + Profile · Option 1"; Stage B). Render
// only: LibraryStageB.jsx owns the data, so Storybook can draw every state.
// Shown at /my-lists.
//
// One page in the style of Home: a search box, Sort and filter and New list
// at the top; the media chips; the show to pick up; then a row of covers per
// shelf (In progress, Want, Finished) and a row of lists. The chips, the
// search box and the filters apply to every row at once, and while one is on
// a line under the chips says what and offers Clear. A row's "See all" opens
// that shelf whole, as a grid or as rows. The panel behind Sort and filter is
// LibraryStageBFilters.jsx.
//
// Where web departs from the iPhone page, on purpose: there is no picture in
// the heading (the top bar already has the account's), the search box is
// always showing rather than behind a button, the tools stay on a shelf opened
// whole, and a list opens its own page (/my-lists/:key).
//
// Books, audiobooks, games, anime and manga sit on the same shelves as movies
// and TV (libraryShelvesWithMedia), each drawn as the same upright poster with
// its cover zoomed to fill. A cover from the catalog is a whole address
// (item.coverUrl), not a TMDB path. Such a title has no bookmark here: its
// status is changed on its own page.
//
// Mobile: apps/mobile/components/stageB/LibraryStageB.tsx (same rules from
// @plot/core/libraryStageB.js, same words from copy/libraryStageB.js).
import { COMMON } from '@plot/core/copy/common.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { MEDIA } from '@plot/core/copy/media.js';
import { LIBRARY_KINDS, LIBRARY_VIEWS } from '@plot/core/libraryStageB.js';
import { titleCount } from '@plot/core/listCollections.js';
import { coverThumbUrl } from '@plot/core/mediaCatalog.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { NewsShelf } from './HomeShelvesStageBView.jsx';
import { NEWS } from '@plot/core/copy/news.js';
import SearchField from '../SearchField.jsx';
import Segmented from '../Segmented.jsx';
import { Cover, PosterCard } from './HomeStageBView.jsx';
import StateStageB, { StateStageBSkeleton } from './StateStageB.jsx';
import './HomeShelvesStageB.css';
import './LibraryStageB.css';

const L = LIBRARY_STAGE_B;
const PG = L.page;
const SHELVES = /** @type {const} */ (['watching', 'want', 'watched']);
const VIEW_OPTIONS = LIBRARY_VIEWS.map(value => ({ value, label: L.views[value] }));
// How many covers a row shows before its "See all".
const ROW_LIMIT = 12;

/** A book's, game's, anime's or manga's own cover; the small file for a small row. */
const catalogCover = (item, small = false) => (small ? coverThumbUrl(item.coverUrl) : item.coverUrl) || null;

/** A book, game, anime or manga in a row of covers: PosterCard's markup, with the catalog's own cover. */
function CatalogCard({ item, kind, meta, onOpen }) {
  const src = catalogCover(item);
  return (
    <li className="hb-card">
      <div className="hb-card-art">
        <button type="button" className="hb-card-open" onClick={() => onOpen(item)} aria-label={MEDIA.withShown(L.open(item.title), kind)}>
          <span className={`hb-cover${src ? '' : ' hb-cover--bare'}`}>
            {src ? <img src={src} alt="" loading="lazy" /> : <span className="hb-cover-title">{item.title}</span>}
          </span>
        </button>
      </div>
      <p className="hb-card-title">{item.title}</p>
      <p className="hb-card-meta">{meta}</p>
    </li>
  );
}

function Item({ item, view, canUnsave, onOpen, onUnsave, art }) {
  const path = item.mediaItemId ? catalogCover(item, view !== 'grid') : art(item.posterPath, view === 'grid' ? 'w342' : 'w92');
  const meta = L.cardMeta(item.year, L.kindNames[item.kind]);
  const unsave = canUnsave && (
    <button type="button" className="lb-save" onClick={() => onUnsave(item)} aria-label={L.unsave(item.title)}>
      <Icon name="bookmark" size={16} filled />
    </button>
  );
  if (view === 'list') {
    return (
      <li className="lb-row">
        <button type="button" className="lb-row-main" onClick={() => onOpen(item)} aria-label={MEDIA.withShown(L.open(item.title), meta)}>
          <span className="lb-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
          <span className="lb-row-text">
            {/* The space keeps the title and meta apart when read as one string; flex layout does not draw it. */}
            <span className="lb-row-title">{item.title}</span>{' '}
            <span className="lb-row-meta">{meta}</span>
          </span>
        </button>
        {unsave}
      </li>
    );
  }
  return (
    <li className="lb-card">
      <div className="lb-card-art">
        <button type="button" className={`lb-cover${path ? '' : ' lb-cover--bare'}`} onClick={() => onOpen(item)} aria-label={L.open(item.title)}>
          {path ? <img src={path} alt="" loading="lazy" /> : <span className="lb-cover-title">{item.title}</span>}
        </button>
        {unsave}
      </div>
      <p className="lb-card-title">{item.title}</p>
      <p className="lb-card-meta">{meta}</p>
    </li>
  );
}

function ListCard({ card, onOpen, art }) {
  return (
    <li className="lb-listcard">
      <button type="button" onClick={() => onOpen(card)} aria-label={MEDIA.withShown(L.openList(card.name), L.listCount(card.count))}>
        <span className="lb-listcard-covers">
          {[0, 1, 2].map(i => <span key={i}>{art(card.covers[i], 'w185') && <img src={art(card.covers[i], 'w185')} alt="" loading="lazy" />}</span>)}
        </span>
        <span className="lb-listcard-name">{card.name}</span>
        <span className="lb-listcard-count">{L.listCount(card.count)}</span>
      </button>
    </li>
  );
}

/** A row's heading in Home's style: the name, a quiet line under it, and "See all". */
function RowHead({ id, title, sub, seeAllLabel, onSeeAll }) {
  return (
    <div className="hb-shelf-head">
      <div className="hb-shelf-titles">
        <h2 id={id} className="hb-shelf-title">{title}</h2>
        <p className="hb-shelf-sub">{sub}</p>
      </div>
      {onSeeAll && (
        <button type="button" className="hb-see-all" onClick={onSeeAll} aria-label={seeAllLabel}>
          <span>{MEDIA.seeAll}</span>
          <Icon name="chevronRight" size={16} />
        </button>
      )}
    </div>
  );
}

function PickUp({ pickUp }) {
  const percent = Math.round(Math.max(0, Math.min(1, pickUp.progress)) * 100);
  return (
    <section className="hs-panel lb-pickup" aria-labelledby="lb-pickup-title">
      <button type="button" className="hs-poster-open" onClick={pickUp.onOpen} aria-label={L.open(pickUp.title)}>
        <Cover path={pickUp.posterPath} title={pickUp.title} size="w342" />
      </button>
      <div className="hs-copy">
        <p className="hb-eyebrow hb-eyebrow--accent">{PG.pickUp}</p>
        <h2 id="lb-pickup-title" className="hs-heading">{pickUp.title}</h2>
        <p className="hs-body">{PG.caption(L.kindNames.tv, PG.episode(pickUp.season, pickUp.episode))}</p>
        <span className="hb-bar lb-pickup-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
        <p className="hs-body">{PG.percentWatched(percent)}</p>
      </div>
      <div className="hs-rail">
        <button type="button" className="hs-round is-on" onClick={pickUp.onOpen} aria-label={PG.details} title={PG.details}><Icon name="chevronRight" size={20} /></button>
        <button type="button" className="hs-round" onClick={pickUp.onShare} aria-label={PG.share} title={PG.share}><Icon name="upload" size={20} /></button>
      </div>
    </section>
  );
}

function InsightsCard({ insights, art }) {
  const backdrop = art(insights.artPath, 'w780');
  return (
    <section className="hb-shelf" aria-labelledby="lb-insights-title">
      <div className="hb-shelf-head">
        <div className="hb-shelf-titles">
          <h2 id="lb-insights-title" className="hb-shelf-title">{PG.insights.title}</h2>
          <p className="hb-shelf-sub">{PG.insights.sub}</p>
        </div>
      </div>
      <button type="button" className="lb-insights" onClick={insights.onOpen} aria-label={PG.insights.open}>
        {/* Artwork from the title finished last, under a scrim so the words read. */}
        {backdrop && <img className="lb-insights-art" src={backdrop} alt="" loading="lazy" />}
        <span className="lb-insights-scrim" aria-hidden="true" />
        <span className="lb-insights-words">
          <span className="lb-insights-label">{PG.insights.typeLabel}</span>
          <span className="lb-insights-name">{insights.typeName ?? PG.insights.typeUnknown}</span>
        </span>
        <span className="lb-insights-tiles">
          {insights.counts.map(tile => (
            <span key={tile.label} className="lb-insights-tile">
              <span className="lb-insights-number">{tile.count}</span>
              <span className="lb-insights-tile-label">{tile.label}</span>
            </span>
          ))}
        </span>
      </button>
    </section>
  );
}

/**
 * @param {{
 *   showing: 'page' | 'watching' | 'want' | 'watched' | 'lists',
 *   onShow: (showing: any) => void,
 *   kind: import('@plot/core/libraryStageB.js').LibraryKind,
 *   kinds?: readonly string[],
 *   readOnlyKinds?: string[],
 *   onKind: (kind: any) => void,
 *   query: string,
 *   onQuery: (query: string) => void,
 *   filterCount: number,
 *   filterNames: string[],
 *   onOpenFilters: () => void,
 *   filtersRef?: import('react').Ref<HTMLButtonElement>,
 *   onClear: () => void,
 *   page: ReturnType<typeof import('@plot/core/libraryStageB.js').libraryPage>,
 *   saved: { want: number, watching: number, watched: number },
 *   lists: { id: string, name: string, count: number, covers: string[] }[],
 *   favorites?: null | { title: string, items: any[], none?: boolean },
 *   readingList?: any[],
 *   pickUp?: null | { title: string, posterPath: string | null, season: number, episode: number, progress: number, onOpen: () => void, onShare: () => void },
 *   insights?: null | { artPath: string | null, typeName: string | null, counts: { label: string, count: number }[], onOpen: () => void },
 *   services?: null | { checking: boolean, checked: number, total: number, hasMore: boolean, onMore: () => void },
 *   loading: boolean,
 *   view: import('@plot/core/libraryStageB.js').LibraryViewMode,
 *   onView: (view: any) => void,
 *   onNewList: (() => void) | null,
 *   newListRef?: import('react').Ref<HTMLButtonElement>,
 *   onOpen: (item: any) => void,
 *   onUnsave: ((item: any) => void) | null,
 *   onOpenList: (card: any) => void,
 *   onFindTitles?: (() => void) | null,
 *   more?: { label: string, onOpen: () => void } | null,
 *   failed?: boolean,
 *   onRetry?: (() => void) | null,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props  `page` is every shelf after the chip, the search box, the filters and the sort; `saved` is how many
 *   each shelf holds before any of them. `kinds` is the chips (libraryKinds). `services` is set only while "only on my services" still has titles to
 *   look up. `more` is the fuller page behind the shelf that is open (History, Smart lists). `onNewList` and
 *   `onUnsave` are null on a read-only account.
 */
export default function LibraryStageBView({
  showing, onShow, kind, kinds = LIBRARY_KINDS, readOnlyKinds = [], onKind, query, onQuery, filterCount, filterNames, onOpenFilters, filtersRef, onClear,
  page, saved, lists, favorites = null, readingList = [], pickUp = null, insights = null, services = null, loading, view, onView, onNewList, newListRef,
  onOpen, onUnsave, onOpenList, onFindTitles = null, more = null, failed = false, onRetry = null,
  art = (path, size) => (path ? posterUrl(path, size) : null),
}) {
  const onPage = showing === 'page';
  const onLists = showing === 'lists';
  const shelf = onPage || onLists ? null : showing;
  const narrowed = filterCount > 0 || query.trim() !== '';
  const settling = !!services;
  const nothingSaved = !narrowed && kind === 'all' && page.total === 0 && lists.length === 0 && !(favorites?.items.length > 0) && readingList.length === 0;
  const items = shelf ? page[shelf] : [];

  const noMatches = <StateStageB icon="search" title={PG.noMatches.title} body={PG.noMatches.body} action={PG.clear} onAction={onClear} />;
  const nothingYet = <StateStageB fill={nothingSaved} title={L.empty.want.title} body={L.empty.want.body} action={L.empty.want.action} onAction={onFindTitles} />;

  let body;
  if (loading) {
    body = <StateStageBSkeleton kind={onPage ? 'shelves' : 'rows'} label={L.loading} count={onPage ? 3 : undefined} />;
  } else if (failed) {
    body = <StateStageB kind="error" fill onAction={onRetry} />;
  } else if (onPage) {
    body = nothingSaved ? nothingYet : (
      <>
        {pickUp && <PickUp pickUp={pickUp} />}
        {page.total === 0 && !settling && (
          narrowed ? noMatches
            : kind === 'all' ? nothingYet
              : <StateStageB title={L.empty.kind.title} body={L.empty.kind.body} />
        )}
        {SHELVES.map(id => (page[id].length > 0 && (
          <section key={id} className="hb-shelf" aria-labelledby={`lb-shelf-${id}`}>
            <RowHead id={`lb-shelf-${id}`} title={PG.shelves[id]} sub={PG.subs[id](page[id].length)} seeAllLabel={PG.seeAll(PG.shelves[id])} onSeeAll={() => onShow(id)} />
            <ul className="hb-rail">
              {page[id].slice(0, ROW_LIMIT).map(item => {
                const Card = item.mediaItemId ? CatalogCard : PosterCard;
                return <Card key={item.key} item={item} kind={L.kindNames[item.kind]} meta={PG.caption(L.kindNames[item.kind], item.year)} onOpen={onOpen} />;
              })}
            </ul>
          </section>
        )))}
        {insights && !narrowed && <InsightsCard insights={insights} art={art} />}
        {/* No favorites at all yet: the heading and one line saying how (Savannah, 29 Dec 2026). */}
        {favorites?.none && !narrowed && (
          <section className="hb-shelf" aria-labelledby="lb-shelf-favorites-none">
            <h2 id="lb-shelf-favorites-none" className="hb-shelf-title">{favorites.title}</h2>
            <p className="lb-favorites-hint"><span className="lb-favorites-heart" aria-hidden="true"><Icon name="heart" size={14} filled /></span>{PG.favoritesEmpty}</p>
          </section>
        )}
        {favorites && favorites.items.length > 0 && (
          <section className="hb-shelf" aria-labelledby="lb-shelf-favorites">
            <RowHead id="lb-shelf-favorites" title={favorites.title} sub={titleCount(favorites.items.length)} />
            <ul className="hb-rail">
              {favorites.items.slice(0, ROW_LIMIT).map(item => {
                const Card = item.mediaItemId ? CatalogCard : PosterCard;
                return <Card key={item.key} item={item} kind={L.kindNames[item.kind]} meta={PG.caption(L.kindNames[item.kind], item.year)} onOpen={onOpen} />;
              })}
            </ul>
          </section>
        )}
        {/* The news stories saved from Home. Not narrowed by the chips or search: those are about titles. */}
        {!narrowed && <NewsShelf posts={readingList} id="lb-shelf-reading" title={NEWS.readingList.title} sub={NEWS.readingList.sub(readingList.length)} />}
        {lists.length > 0 && !narrowed && (
          <section className="hb-shelf" aria-labelledby="lb-shelf-lists">
            <RowHead id="lb-shelf-lists" title={L.tabs.lists} sub={PG.subs.lists(lists.length)} seeAllLabel={PG.seeAll(L.tabs.lists)} onSeeAll={() => onShow('lists')} />
            <ul className="hb-rail lb-list-rail">{lists.map(card => <ListCard key={card.id} card={card} onOpen={onOpenList} art={art} />)}</ul>
          </section>
        )}
      </>
    );
  } else if (onLists) {
    body = lists.length === 0
      ? <StateStageB fill title={L.empty.lists.title} body={L.empty.lists.body} action={L.empty.lists.action ?? null} onAction={onNewList} />
      : <ul className="lb-lists">{lists.map(card => <ListCard key={card.id} card={card} onOpen={onOpenList} art={art} />)}</ul>;
  } else {
    // A shelf that holds something but shows nothing has been narrowed to nothing.
    const empty = saved[shelf] > 0 ? (narrowed ? null : L.empty.kind) : L.empty[shelf];
    body = (
      <>
        <div className="lb-bar">
          <p className="lb-count">{titleCount(items.length)}</p>
          <Segmented options={VIEW_OPTIONS} value={view} onChange={onView} ariaLabel={L.viewLabel} className="lb-view" />
        </div>
        {items.length > 0 ? (
          <ul className={view === 'grid' ? 'lb-grid' : 'lb-rows'}>
            {items.map(item => <Item key={item.key} item={item} view={view} canUnsave={shelf === 'want' && !!onUnsave && !item.mediaItemId} onOpen={onOpen} onUnsave={onUnsave} art={art} />)}
          </ul>
        ) : settling ? null : empty ? (
          <StateStageB title={empty.title} body={empty.body} action={shelf === 'want' ? empty.action ?? null : null} onAction={shelf === 'want' ? onFindTitles : null} />
        ) : noMatches}
      </>
    );
  }

  return (
    <div className="lb-page">
      <div className="lb-head">
        <div className="lb-title">
          {!onPage && (
            <button type="button" className="lb-back" onClick={() => onShow('page')} aria-label={COMMON.back}>
              <Icon name="chevronRight" size={22} />
            </button>
          )}
          <h1 className="lb-heading">{onPage ? PG.heading : onLists ? L.tabs.lists : PG.shelves[shelf]}</h1>
        </div>
        <div className="lb-tools">
          {!onLists && <SearchField value={query} onChange={onQuery} placeholder={PG.search} className="lb-search" />}
          {!onLists && (
            <button type="button" className="lb-tool" onClick={onOpenFilters} ref={filtersRef} aria-label={filterCount > 0 ? PG.filtersOn(filterCount) : undefined}>
              <Icon name="sort" size={16} /><span>{PG.sortAndFilter}</span>
              {filterCount > 0 && <span className="lb-tool-badge" aria-hidden="true">{filterCount}</span>}
            </button>
          )}
          {onNewList && (
            <button type="button" className="lb-tool" onClick={onNewList} ref={newListRef}>
              <Icon name="plus" size={16} /><span>{L.newList}</span>
            </button>
          )}
        </div>
      </div>

      {!onLists && (
        <div className="lb-chips" role="radiogroup" aria-label={L.kindsLabel}>
          {kinds.map(id => (
            <button key={id} type="button" role="radio" aria-checked={kind === id} className={`lb-chip${kind === id ? ' is-on' : ''}`} onClick={() => onKind(id)}>{L.kinds[id]}{readOnlyKinds.includes(id) && <span className="lb-chip-tag">{L.readOnlyTag}</span>}</button>
          ))}
        </div>
      )}

      {!onLists && narrowed && !loading && (
        <div className="lb-line" role="status">
          <p>{PG.filtersLine(shelf ? items.length : page.total, filterNames)}</p>
          <button type="button" className="btn btn-text btn-sm" onClick={onClear}>{PG.clear}</button>
        </div>
      )}
      {/* How far "only on my services" has got, while there is more to look up. */}
      {!onLists && services && (
        <div className="lb-line" role="status">
          <p>{services.checking ? PG.checking : PG.checked(services.checked, services.total)}</p>
          {services.hasMore && <button type="button" className="btn btn-text btn-sm" onClick={services.onMore}>{PG.checkMore}</button>}
        </div>
      )}

      <div className="lb-body" aria-busy={loading}>
        {body}
        {/* The fuller page behind a shelf: History behind Finished, Smart lists behind Lists. */}
        {!loading && !failed && !onPage && more && (
          <button type="button" className="lb-more" onClick={more.onOpen}>
            {more.label}<Icon name="chevronRight" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
