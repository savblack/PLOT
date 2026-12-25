// The Library's Sort and filter panel (Figma "Proposal / Library + Profile ·
// Option 1", Sort and filter). Render only: LibraryStageB.jsx owns the
// choices. A dialog on a wide screen and a sheet on a phone.
//
// Each choice applies as it is picked, so the page behind and the count on
// the button are already right; Done and "Show 12 titles" both just close.
//
// Mobile: the BottomSheet in apps/mobile/components/stageB/LibraryStageB.tsx
// (same options from @plot/core/libraryStageB.js).
import { COMMON } from '@plot/core/copy/common.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { LIBRARY_DECADES, LIBRARY_RATINGS, LIBRARY_SORTS, NO_LIBRARY_FILTERS } from '@plot/core/libraryStageB.js';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import './LibraryStageB.css';

const L = LIBRARY_STAGE_B;
const PG = L.page;
const SORTS = LIBRARY_SORTS.map(id => ({ id, label: L.sorts[id] }));
const DECADES = ['any', ...LIBRARY_DECADES].map(id => ({ id, label: PG.decades[id] }));
const RATINGS = ['any', ...LIBRARY_RATINGS].map(id => ({ id, label: PG.ratings[id] }));

/** One question in the panel: a label and its answers as chips, one chosen. */
function Choice({ label, options, value, onPick }) {
  return (
    <div className="lb-choice">
      <p className="lb-choice-label">{label}</p>
      <div className="lb-choice-chips" role="radiogroup" aria-label={label}>
        {options.map(option => (
          <button key={option.id} type="button" role="radio" aria-checked={value === option.id} className={`lb-chip${value === option.id ? ' is-on' : ''}`} onClick={() => onPick(option.id)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * @param {{
 *   sort: import('@plot/core/libraryStageB.js').LibrarySort,
 *   onSort: (sort: any) => void,
 *   filters: import('@plot/core/libraryStageB.js').LibraryFilters,
 *   onFilters: (filters: import('@plot/core/libraryStageB.js').LibraryFilters) => void,
 *   genres: { id: number, name: string }[],
 *   hasServices: boolean,
 *   total: number | null,
 *   onClose: () => void,
 *   returnFocusRef?: import('react').RefObject<HTMLElement | null>,
 * }} props  `genres` is only the genres a saved title carries (libraryGenres). `total` is how many titles the
 *   page shows now, or null while "only on my services" is still looking titles up.
 */
export default function LibraryStageBFilters({ sort, onSort, filters, onFilters, genres, hasServices, total, onClose, returnFocusRef }) {
  const none = filters.decade === 'any' && filters.rating === 'any' && filters.genre === 'any' && !filters.services;
  return (
    <ResponsiveDialog
      title={PG.sortAndFilter}
      closeLabel={COMMON.done}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      contentClassName="lb-panel"
      footer={(
        <div className="lb-panel-foot">
          <button type="button" className="btn btn-text btn-sm" onClick={() => onFilters(NO_LIBRARY_FILTERS)} disabled={none}>{PG.clearAll}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>{total == null ? COMMON.done : PG.show(total)}</button>
        </div>
      )}
    >
      <Choice label={L.sortBy} options={SORTS} value={sort} onPick={onSort} />
      {genres.length > 0 && (
        <Choice
          label={PG.genre}
          options={[{ id: 'any', label: PG.anyGenre }, ...genres.map(g => ({ id: g.id, label: g.name }))]}
          value={filters.genre}
          onPick={genre => onFilters({ ...filters, genre })}
        />
      )}
      <Choice label={PG.released} options={DECADES} value={filters.decade} onPick={decade => onFilters({ ...filters, decade })} />
      <Choice label={PG.rating} options={RATINGS} value={filters.rating} onPick={rating => onFilters({ ...filters, rating })} />
      <div className="lb-switch-row">
        <div className="lb-switch-text">
          <p className="lb-switch-label">{PG.services}</p>
          <p className="lb-switch-note">{hasServices ? PG.servicesNote : PG.servicesMissing}</p>
        </div>
        <button
          type="button" role="switch" className="lb-switch" aria-checked={filters.services} aria-label={PG.services}
          disabled={!hasServices && !filters.services}
          onClick={() => onFilters({ ...filters, services: !filters.services })}
        />
      </div>
    </ResponsiveDialog>
  );
}
