// Search (Figma "Web / Search" browse and results, and their phone frames;
// Stage B). Render only: SearchStageB.jsx owns the data, so Storybook can
// draw every state. Shown at /search; the live
// app's search is the palette (SearchPalette.jsx).
//
// Nothing typed: "Trending now" and "Browse by media". Typing: the results,
// two columns on desktop, with a count on each kind chip.
//
// A sentence that reads as a request ("a funny movie under 2 hours") also
// gets titles that fit it (`matches`, from @plot/core/searchMatches.js): under
// the results by name, or above them when nothing by that name was found. It
// is ordinary search: no name, no count, and nothing is drawn when it has
// nothing. "Describe search", the counted one, is on iPhone only.
//
// When the matches go first they are the answer: the chips count (and
// filter) them, and the results by name, which only share a word with what
// was typed, wait behind a quiet "Titles named …" link
// (searchMatchesView in @plot/core/searchMatches.js).
//
// Mobile: apps/mobile/app/(app)/search.tsx (same rules from @plot/core/searchStageB.js).
import { useState } from 'react';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { SEARCH_MEDIA_KINDS, searchKindHasTrending } from '@plot/core/searchStageB.js';
import { searchMatchesView } from '@plot/core/searchMatches.js';
import StateStageB from './StateStageB.jsx';
import { titleForView } from '@plot/core/navigation.js';
import Icon from '../Icon.jsx';
import KebabMenu from '../KebabMenu.jsx';
import ReadOnlyLine from '../ReadOnlyLine.jsx';
import SearchField from '../SearchField.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './SearchStageB.css';

const S = SEARCH_STAGE_B;
const KIND_ICON = { movie: 'film', tv: 'tv', anime: 'bolt', book: 'book', game: 'game' };
const RAIL_COUNT = 8;
const MATCH_COUNT = 5;

// `settled`: every count is in. Only then does a kind with nothing found drop out
// (never All, never the one picked), so the row doesn't jump while results arrive.
function KindChips({ kind, counts, settled, onKind }) {
  const shown = SEARCH_MEDIA_KINDS.filter(id => !counts || !settled || id === 'all' || id === kind || counts[id] > 0);
  return (
    <div className="sb-chips" role="radiogroup" aria-label={S.kindsLabel}>
      {shown.map(id => (
        <button key={id} type="button" role="radio" aria-checked={kind === id} className={`sb-chip${kind === id ? ' is-on' : ''}${counts ? ' sb-chip--small' : ''}`} onClick={() => onKind(id)}>
          {counts && counts[id] != null ? S.kindCount(S.kinds[id], counts[id]) : S.kinds[id]}
        </button>
      ))}
    </div>
  );
}

function TrendingCard({ item, kind, saved, onOpen, onToggleSave, art }) {
  const path = art(item.poster_path, 'w342');
  const year = String(item.release_date || item.first_air_date || '').slice(0, 4);
  // A show from TMDB carries `name`, a movie `title`.
  const title = item.title || item.name || '';
  return (
    <li className="sb-card">
      <div className="sb-card-art">
        <button type="button" className={`sb-cover${path ? '' : ' sb-cover--bare'}`} onClick={() => onOpen(item)} aria-label={MEDIA.withShown(S.open(title), S.kindNames[kind])}>
          {path ? <img src={path} alt="" loading="lazy" /> : <span className="sb-cover-title">{title}</span>}
        </button>
        {onToggleSave && (
          <button type="button" className={`sb-card-save${saved ? ' is-on' : ''}`} onClick={() => onToggleSave(item)} aria-pressed={saved} aria-label={saved ? S.unsave(title) : S.save(title)}>
            <Icon name="bookmark" size={16} filled={saved} />
          </button>
        )}
      </div>
      <p className="sb-card-title">{title}</p>
      <p className="sb-card-meta">{S.cardMeta(year, S.kindNames[kind])}</p>
    </li>
  );
}

// No "Browse by media" tiles: the chips above already pick the media (Savannah, 24 Dec 2026).
function Browse({ trending, kind, cards }) {
  const [all, setAll] = useState(false);
  const shown = all ? trending.items : trending.items.slice(0, RAIL_COUNT);
  // Nothing to browse without it: the one shared message and Try again.
  if (trending.failed) return <StateStageB kind="error" fill onAction={trending.retry} />;
  // Books and Games have no trending list: one line says how to find one.
  const findOnly = !searchKindHasTrending(kind);
  return (
    <>
      {findOnly ? (
        <p className="sb-find-prompt">{S.findPrompt[kind]}</p>
      ) : (
      <section className="sb-section" aria-labelledby="sb-trending">
        <div className="sb-section-head">
          <h2 id="sb-trending" className="sb-section-title">{S.trending}</h2>
          {trending.items.length > RAIL_COUNT && (
            <button type="button" className="sb-see-all" onClick={() => setAll(v => !v)} aria-expanded={all}>
              <span>{all ? S.showLess : S.seeAll}</span>
              <Icon name="chevronRight" size={16} />
            </button>
          )}
        </div>
        {trending.loading ? (
          <ul className="sb-rail" role="status" aria-label={S.loading}>
            {Array.from({ length: RAIL_COUNT }, (_, i) => <li key={i} role="presentation" className="sb-card sb-card--skeleton"><span className="sb-cover" /></li>)}
          </ul>
        ) : (
          <ul className={`sb-rail${all ? ' sb-rail--grid' : ''}`}>
            {shown.map(item => (
              <TrendingCard key={`${item.media_type}-${item.id}`} item={item} kind={cards.kindOf(item)} saved={cards.isSaved(item)} onOpen={cards.onOpen} onToggleSave={cards.onToggleSave} art={cards.art} />
            ))}
          </ul>
        )}
      </section>
      )}
    </>
  );
}

function StatusButton({ row, busy, onToggleSave }) {
  const title = row.item.title;
  if (row.status === 'watched') return <span className="sb-status sb-status--watched"><Icon name="check" size={14} /><span>{S.watched}</span></span>;
  if (row.status === 'watching') return <span className="sb-status sb-status--watching"><Icon name="play" size={12} filled /><span>{S.watching}</span></span>;
  // No save handler: movies and TV are read-only on this person's free plan.
  if (!onToggleSave) return null;
  const saved = row.status === 'want';
  return (
    <button type="button" className="sb-status sb-status--want" onClick={() => onToggleSave(row.item)} disabled={busy} aria-pressed={saved} aria-label={S.wantLabel(title)}>
      <Icon name="bookmark" size={14} filled={saved} />
      <span>{S.want}</span>
    </button>
  );
}

function ResultRow({ row, text, busy, actions, art }) {
  if (row.type !== 'title') {
    // A person, a friend, a franchise, or a book or game: one tap opens it.
    return (
      <li className="sb-row">
        <button type="button" className="sb-row-main" onClick={() => actions.onOpenOther(row)}>
          <span className={`sb-thumb${text.round ? ' sb-thumb--round' : ''}`}>{text.image ? <img src={text.image} alt="" loading="lazy" /> : <span aria-hidden="true">{text.title.charAt(0).toUpperCase()}</span>}</span>
          <span className="sb-row-text">
            <span className="sb-row-title">{text.title}</span>
            <span className="sb-row-meta"><span className="sb-badge">{text.kind}</span>{text.meta && <span>{text.meta}</span>}</span>
          </span>
        </button>
      </li>
    );
  }
  const path = art(row.item.poster_path, 'w92');
  const menu = [
    actions.onSeen && row.status !== 'watched' && { label: S.seen, onClick: () => actions.onSeen(row.item) },
    actions.onToggleSave && row.status === 'want' && { label: S.removeSaved, onClick: () => actions.onToggleSave(row.item) },
  ].filter(Boolean);
  return (
    <li className="sb-row">
      <button type="button" className="sb-row-main" onClick={() => actions.onOpen(row.item)} aria-label={MEDIA.withShown(S.open(row.item.title), S.kindNames[row.kind], text.meta)}>
        <span className="sb-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
        <span className="sb-row-text">
          {/* The spaces keep each part's words apart when the row is read as one string; flex layout does not draw them. */}
          <span className="sb-row-title">{row.item.title}</span>{' '}
          <span className="sb-row-meta">
            <span className="sb-badge"><Icon name={KIND_ICON[row.kind]} size={12} />{S.kindNames[row.kind]}</span>
            {text.meta && <>{' '}<span>{text.meta}</span></>}
          </span>
        </span>
      </button>
      <StatusButton row={row} busy={busy} onToggleSave={actions.onToggleSave} />
      {menu.length > 0 && <KebabMenu ariaLabel={S.more(row.item.title)} items={menu} buttonClassName="sb-more" />}
    </li>
  );
}

/* Titles that fit what was typed, when it reads as a request. Still loading
   is drawn only where the block goes first, so nothing under the results
   appears and then goes away. */
function Matches({ matches, kind, cards }) {
  const items = kind === 'all' ? matches.items : matches.items.filter(item => cards.kindOf(item) === kind);
  const waiting = matches.loading && matches.lead;
  if (!waiting && items.length === 0) return null;
  return (
    <section className="sb-section sb-matches" aria-labelledby="sb-matches" aria-busy={waiting}>
      <div className="sb-section-head">
        <h2 id="sb-matches" className="sb-section-title">{S.matches}</h2>
        {matches.onCreate && <button type="button" className="sb-see-all" onClick={matches.onCreate}>{S.createSmartList}</button>}
      </div>
      {waiting ? (
        <ul className="sb-rail sb-rail--grid" role="status" aria-label={S.loading}>
          {Array.from({ length: MATCH_COUNT }, (_, i) => <li key={i} className="sb-card sb-card--skeleton"><span className="sb-cover" /></li>)}
        </ul>
      ) : (
        <ul className="sb-rail sb-rail--grid">
          {items.map(item => (
            <TrendingCard key={`${item.media_type}-${item.id}`} item={item} kind={cards.kindOf(item)} saved={cards.isSaved(item)} onOpen={matches.onOpen} onToggleSave={cards.onToggleSave} art={cards.art} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * @param {{
 *   query: string,
 *   recent?: { items: string[], open: (text: string) => void, clear?: () => void },
 *   onQuery: (value: string) => void,
 *   kind: import('@plot/core/searchStageB.js').SearchKindFilter,
 *   onKind: (kind: import('@plot/core/searchStageB.js').SearchKindFilter) => void,
 *   trending: { items: any[], loading: boolean, failed: boolean, retry: () => void },
 *   cards: { kindOf: (item: any) => string, isSaved: (item: any) => boolean, onOpen: (item: any) => void, onToggleSave: ((item: any) => void) | null, art: (path: string | null | undefined, size: string) => string | null },
 *   results: null | {
 *     rows: import('@plot/core/searchStageB.js').SearchRow[],
 *     counts: Record<string, number | null>,
 *     loading: boolean,
 *     searched: boolean,
 *     textFor: (row: any) => { title: string, meta: string, kind?: string, image?: string | null, round?: boolean },
 *     busyKey: string | null,
 *     saveFailed: boolean,
 *     actions: { onOpen: Function, onOpenOther: Function, onToggleSave: Function | null, onSeen: Function | null },
 *   },
 *   matches?: null | { lead: boolean, loading: boolean, items: any[], onCreate?: (() => void)|null, onOpen: (item: any) => void },
 *   autoFocus?: boolean,
 *   readOnlyNote?: string | null,
 * }} props  `readOnlyNote` (FREE_PLAN.readOnly.screen): movies and TV are read-only on this
 *   person's free plan, so `onToggleSave` and `onSeen` are null and the note is shown once.
 *   `results` is null until something is typed. `matches` is null unless what was typed reads
 *   as a request; `lead` puts it above the results by name (none of them holds the words typed).
 */
export default function SearchStageBView({ query, recent, onQuery, kind, onKind, trending, cards, results, matches = null, autoFocus = false, readOnlyNote = null }) {
  const block = results && matches ? <Matches matches={matches} kind={kind} cards={cards} /> : null;
  const lead = !!block && matches.lead;
  // Shown, or on its way and going first: the "No matches" page stays out of it.
  const answered = !!matches && (matches.loading ? matches.lead : matches.items.length > 0);
  // "Titles named …" opened, for this text only: new words close it again.
  const typed = query.trim();
  const [byNameFor, setByNameFor] = useState(/** @type {string|null} */ (null));
  const view = searchMatchesView(
    matches && { placement: matches.lead ? 'lead' : 'below', loading: matches.loading, items: matches.items },
    { byName: results?.counts, byNameOpen: byNameFor === typed, kindOf: cards.kindOf },
  );
  const byNameLink = view.matchesFirst && !!results && results.counts.all > 0;
  return (
    <div className={`sb-page${results ? ' sb-page--results' : ''}`}>
      <h1 className="sb-heading">{titleForView('search')}</h1>
      <SearchField value={query} onChange={onQuery} placeholder={S.placeholder} className="sb-field" autoFocus={autoFocus} />
      {readOnlyNote && <ReadOnlyLine className="read-only-line" text={readOnlyNote} />}
      <KindChips kind={kind} counts={results && results.searched ? view.counts : null} settled={!!results && results.searched && !results.loading && !matches?.loading} onKind={onKind} />

      {!results && recent?.items.length > 0 && (
        <section>
          <div className="sb-section-head">
            <h2 className="sb-section-title">{S.recent}</h2>
            {recent.clear && (
              <button type="button" className="sb-see-all" onClick={recent.clear} aria-label={S.clearRecentLabel}>{S.clearRecent}</button>
            )}
          </div>
          <div className="sb-chips">
            {recent.items.map(text => <button key={text} type="button" className="sb-chip" onClick={() => recent.open(text)}>{text}</button>)}
          </div>
        </section>
      )}
      {!results ? (
        <Browse trending={trending} kind={kind} cards={cards} />
      ) : (
        <>
          {lead && block}
          {byNameLink && (
            <button type="button" className="sb-see-all" onClick={() => setByNameFor(view.byNameHidden ? typed : null)} aria-expanded={!view.byNameHidden}>
              <span>{S.titlesNamed(typed)}</span>
              <Icon name="chevronRight" size={16} />
            </button>
          )}
          {view.byNameHidden ? (results.saveFailed ? <p className="sb-note" role="alert">{S.saveError}</p> : null) : answered && results.rows.length === 0 && !results.saveFailed ? null : (
            <section className="sb-results" aria-label={S.results} aria-busy={results.loading}>
              {results.saveFailed && <p className="sb-note" role="alert">{S.saveError}</p>}
              {lead && results.rows.length > 0 && <h2 className="sb-section-title">{S.byName}</h2>}
              {results.rows.length > 0 ? (
                <ul className="sb-list">
                  {results.rows.map(row => (
                    <ResultRow key={row.key} row={row} text={results.textFor(row)} busy={results.busyKey === row.key} actions={results.actions} art={cards.art} />
                  ))}
                </ul>
              ) : answered ? null : results.loading || !results.searched ? (
                <p className="sb-note" role="status">{S.loading}</p>
              ) : (
                results.counts.all > 0
                  ? <StateStageB fill title={S.noneOfKind} body={null} action={null} />
                  : <StateStageB fill title={S.noMatches(query.trim())} body={S.noMatchesBody} action={S.clear} onAction={() => onQuery('')} />
              )}
            </section>
          )}
          {!lead && block}
        </>
      )}
    </div>
  );
}
