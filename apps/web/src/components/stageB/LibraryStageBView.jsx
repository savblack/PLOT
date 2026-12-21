// Library (Figma "Web / Library" and "Mobile / Library"; Stage B). Render
// only: LibraryStageB.jsx owns the data, so Storybook can draw every state.
// Shown at /my-lists while STAGE_B_ENABLED is on.
//
// Kind chips, then one tab per shelf with its count (Want to watch, Watching,
// Watched, Lists), as a grid of covers or as rows.
//
// Mobile: apps/mobile/app/(app)/my-lists.tsx (same rules from @plot/core/libraryStageB.js).
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { LIBRARY_KINDS, LIBRARY_SORTS, LIBRARY_TABS_B, LIBRARY_VIEWS } from '@plot/core/libraryStageB.js';
import { titleForView } from '@plot/core/navigation.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import KebabMenu from '../KebabMenu.jsx';
import Segmented from '../Segmented.jsx';
import StateStageB, { StateStageBSkeleton } from './StateStageB.jsx';
import './LibraryStageB.css';

const L = LIBRARY_STAGE_B;
const VIEW_OPTIONS = LIBRARY_VIEWS.map(value => ({ value, label: L.views[value] }));

function Item({ item, view, canUnsave, onOpen, onUnsave, art }) {
  const path = art(item.posterPath, view === 'grid' ? 'w342' : 'w92');
  const meta = L.cardMeta(item.year, L.kindNames[item.kind]);
  const unsave = canUnsave && (
    <button type="button" className="lb-save" onClick={() => onUnsave(item)} aria-label={L.unsave(item.title)}>
      <Icon name="bookmark" size={16} filled />
    </button>
  );
  if (view === 'list') {
    return (
      <li className="lb-row">
        <button type="button" className="lb-row-main" onClick={() => onOpen(item)} aria-label={L.open(item.title)}>
          <span className="lb-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
          <span className="lb-row-text">
            <span className="lb-row-title">{item.title}</span>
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
      <button type="button" onClick={() => onOpen(card)} aria-label={L.openList(card.name)}>
        <span className="lb-listcard-covers">
          {[0, 1, 2].map(i => <span key={i}>{art(card.covers[i], 'w185') && <img src={art(card.covers[i], 'w185')} alt="" loading="lazy" />}</span>)}
        </span>
        <span className="lb-listcard-name">{card.name}</span>
        <span className="lb-listcard-count">{L.listCount(card.count)}</span>
      </button>
    </li>
  );
}

/**
 * @param {{
 *   kind: import('@plot/core/libraryStageB.js').LibraryKind,
 *   readOnlyKinds?: string[],
 *   onKind: (kind: any) => void,
 *   tab: import('@plot/core/libraryStageB.js').LibraryTab,
 *   onTab: (tab: any) => void,
 *   counts: Record<string, number>,
 *   items: import('@plot/core/libraryStageB.js').LibraryItem[],
 *   lists: { id: string, name: string, count: number, covers: string[] }[],
 *   hasAny: boolean,
 *   loading: boolean,
 *   view: import('@plot/core/libraryStageB.js').LibraryViewMode,
 *   onView: (view: any) => void,
 *   sort: import('@plot/core/libraryStageB.js').LibrarySort,
 *   onSort: (sort: any) => void,
 *   onNewList: (() => void) | null,
 *   more?: { label: string, onOpen: () => void } | null,
 *   newListRef?: import('react').Ref<HTMLButtonElement>,
 *   onOpen: (item: any) => void,
 *   onUnsave: ((item: any) => void) | null,
 *   onOpenList: (card: any) => void,
 *   onEmptyAction?: (() => void) | null,
 *   failed?: boolean,
 *   onRetry?: (() => void) | null,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props  `hasAny` says the shelf holds something before the kind chip is applied. `onNewList` and `onUnsave` are null on a read-only account.
 */
export default function LibraryStageBView({
  kind, readOnlyKinds = [], onKind, tab, onTab, counts, items, lists, hasAny, loading, view, onView, sort, onSort, onNewList, newListRef, more = null,
  onOpen, onUnsave, onOpenList, onEmptyAction = null, failed = false, onRetry = null, art = (path, size) => (path ? posterUrl(path, size) : null),
}) {
  const onLists = tab === 'lists';
  const empty = onLists ? L.empty.lists : hasAny ? L.empty.kind : L.empty[tab];
  const count = onLists ? lists.length : items.length;
  return (
    <div className="lb-page">
      <div className="lb-head">
        <h1 className="lb-heading">{titleForView('my-lists')}</h1>
        <div className="lb-tools">
          {!onLists && <Segmented options={VIEW_OPTIONS} value={view} onChange={onView} ariaLabel={L.viewLabel} className="lb-view" />}
          {!onLists && (
            <KebabMenu
              ariaLabel={L.sortBy}
              trigger={<><Icon name="sort" size={16} /><span>{L.sort}</span></>}
              buttonClassName="lb-tool"
              items={LIBRARY_SORTS.map(id => ({ label: L.sorts[id], checked: sort === id, onClick: () => onSort(id) }))}
            />
          )}
          {onNewList && (
            <button type="button" className="lb-tool" onClick={onNewList} ref={newListRef}>
              <Icon name="plus" size={16} /><span>{L.newList}</span>
            </button>
          )}
        </div>
      </div>

      <div className="lb-chips" role="radiogroup" aria-label={L.kindsLabel}>
        {LIBRARY_KINDS.map(id => (
          <button key={id} type="button" role="radio" aria-checked={kind === id} className={`lb-chip${kind === id ? ' is-on' : ''}`} onClick={() => onKind(id)}>{L.kinds[id]}{readOnlyKinds.includes(id) && <span className="lb-chip-tag">{L.readOnlyTag}</span>}</button>
        ))}
      </div>

      <div className="lb-tabs" role="tablist" aria-label={L.tabsLabel}>
        {LIBRARY_TABS_B.map(id => (
          <button key={id} type="button" role="tab" id={`lb-tab-${id}`} aria-selected={tab === id} aria-controls="lb-panel" className={`lb-tab${tab === id ? ' is-on' : ''}`} onClick={() => onTab(id)}>
            {loading ? L.tabs[id] : L.tabCount(L.tabs[id], counts[id])}
          </button>
        ))}
      </div>

      <div id="lb-panel" role="tabpanel" aria-labelledby={`lb-tab-${tab}`} aria-busy={loading}>
        {loading ? (
          <StateStageBSkeleton kind="rows" label={L.loading} />
        ) : failed ? (
          <StateStageB kind="error" fill onAction={onRetry} />
        ) : count === 0 ? (
          <StateStageB fill title={empty.title} body={empty.body} action={empty.action ?? null} onAction={onEmptyAction} />
        ) : onLists ? (
          <ul className="lb-lists">{lists.map(card => <ListCard key={card.id} card={card} onOpen={onOpenList} art={art} />)}</ul>
        ) : (
          <ul className={view === 'grid' ? 'lb-grid' : 'lb-rows'}>
            {items.map(item => <Item key={item.key} item={item} view={view} canUnsave={tab === 'want' && !!onUnsave} onOpen={onOpen} onUnsave={onUnsave} art={art} />)}
          </ul>
        )}
        {/* The fuller page behind this shelf: History behind Watched, Smart lists behind Lists. */}
        {!loading && !failed && more && (
          <button type="button" className="lb-more" onClick={more.onOpen}>
            {more.label}<Icon name="chevronRight" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
