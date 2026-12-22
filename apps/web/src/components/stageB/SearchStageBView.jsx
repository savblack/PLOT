// Search (Figma "Web / Search" browse and results, and their phone frames;
// Stage B). Render only: SearchStageB.jsx owns the data, so Storybook can
// draw every state. Shown at /search; the live
// app's search is the palette (SearchPalette.jsx).
//
// Nothing typed: "Trending now" and "Browse by media". Typing: the results,
// two columns on desktop, with a count on each kind chip.
//
// The same field takes a described request ("a funny movie under 2 hours"):
// Enter sends it, and its matches open above the results (`describe`). A
// Free account sees how many it has left today under the field, and a calm
// line with Go Premium once they are used. Premium sees its recent searches.
//
// Mobile: apps/mobile/app/(app)/search.tsx (same rules from @plot/core/searchStageB.js).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { SEARCH_KINDS } from '@plot/core/searchStageB.js';
import StateStageB from './StateStageB.jsx';
import { titleForView } from '@plot/core/navigation.js';
import Icon from '../Icon.jsx';
import KebabMenu from '../KebabMenu.jsx';
import SearchField from '../SearchField.jsx';
import './SearchStageB.css';

const S = SEARCH_STAGE_B;
const D = S.describe;
const KIND_ICON = { movie: 'film', tv: 'tv', anime: 'bolt' };
const RAIL_COUNT = 8;

function KindChips({ kind, counts, onKind }) {
  return (
    <div className="sb-chips" role="radiogroup" aria-label={S.kindsLabel}>
      {SEARCH_KINDS.map(id => (
        <button key={id} type="button" role="radio" aria-checked={kind === id} className={`sb-chip${kind === id ? ' is-on' : ''}${counts ? ' sb-chip--small' : ''}`} onClick={() => onKind(id)}>
          {counts ? S.kindCount(S.kinds[id], counts[id]) : S.kinds[id]}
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
        <button type="button" className={`sb-cover${path ? '' : ' sb-cover--bare'}`} onClick={() => onOpen(item)} aria-label={S.open(title)}>
          {path ? <img src={path} alt="" loading="lazy" /> : <span className="sb-cover-title">{title}</span>}
          <span className="sb-cover-kind">{S.kindNames[kind]}</span>
        </button>
        <button type="button" className={`sb-card-save${saved ? ' is-on' : ''}`} onClick={() => onToggleSave(item)} aria-pressed={saved} aria-label={saved ? S.unsave(title) : S.save(title)}>
          <Icon name="bookmark" size={16} filled={saved} />
        </button>
      </div>
      <p className="sb-card-title">{title}</p>
      <p className="sb-card-meta">{S.cardMeta(year, S.kindNames[kind])}</p>
    </li>
  );
}

function Browse({ trending, kind, onKind, cards }) {
  const [all, setAll] = useState(false);
  const shown = all ? trending.items : trending.items.slice(0, RAIL_COUNT);
  // Nothing to browse without it: the one shared message and Try again.
  if (trending.failed) return <StateStageB kind="error" fill onAction={trending.retry} />;
  return (
    <>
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

      <section className="sb-section" aria-labelledby="sb-browse">
        <div className="sb-section-head">
          <h2 id="sb-browse" className="sb-section-title">{S.browse}</h2>
        </div>
        <ul className="sb-tiles">
          {SEARCH_KINDS.filter(id => id !== 'all').map(id => (
            <li key={id}>
              <button type="button" className={`sb-tile${kind === id ? ' is-on' : ''}`} onClick={() => onKind(id)} aria-pressed={kind === id}>
                <Icon name={KIND_ICON[id]} size={22} />
                <span>{S.kinds[id]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/* The line under the field: how to describe a request, and for a Free
   account how many are left today. */
function DescribeHint({ describe }) {
  return (
    <p className="sb-describe-hint">
      <span>{D.hint}</span>
      {describe.left != null && describe.limit != null && <span className="sb-describe-left">{D.left(describe.left, describe.limit)}</span>}
    </p>
  );
}

/* Premium: past searches, each a chip that runs it again. */
function RecentSearches({ describe }) {
  if (!describe.history.length) return null;
  return (
    <section className="sb-section" aria-labelledby="sb-recent">
      <div className="sb-section-head"><h2 id="sb-recent" className="sb-section-title">{D.recent}</h2></div>
      <ul className="sb-recent">
        {describe.history.map(text => (
          <li key={text}><button type="button" className="sb-chip" onClick={() => describe.onAgain(text)} aria-label={D.again(text)}>{text}</button></li>
        ))}
      </ul>
    </section>
  );
}

/* What a described request came back with: the matches, or one calm line
   saying why there are none (still working, nothing fits, the day's allowance
   is used). Null when no request is in play. */
function Matches({ describe, cards }) {
  const { status, phase } = describe;
  if (status === 'limit') {
    return (
      <section className="sb-section sb-limit" aria-labelledby="sb-limit" role="status">
        <h2 id="sb-limit" className="sb-section-title">{D.limitTitle(describe.limit)}</h2>
        <p className="sb-note">{describe.premiumPath ? D.limitBody : D.limitBodyPlain}</p>
        {describe.premiumPath && <p className="sb-limit-price">{D.limitPrice}</p>}
        {describe.premiumPath && <Link className="btn btn-primary btn-sm sb-limit-go" to={describe.premiumPath}>{D.goPremium}</Link>}
      </section>
    );
  }
  if (status === 'busy') return <p className="sb-note" role="status">{D.busy}</p>;
  if (status === 'working') return <p className="sb-note" role="status">{D.working}</p>;
  if (status !== 'ok' || !describe.request) return null;
  const waiting = phase === 'spinning' || phase === 'setup';
  return (
    <section className="sb-section" aria-labelledby="sb-matches" aria-busy={waiting}>
      <div className="sb-section-head">
        <h2 id="sb-matches" className="sb-section-title">{D.matchesFor(describe.request)}</h2>
        {describe.onSaveSmartList && phase === 'results' && (
          <button type="button" className="btn btn-secondary btn-sm sb-matches-save" onClick={describe.onSaveSmartList}>{D.saveSmartList}</button>
        )}
      </div>
      {waiting ? <p className="sb-note" role="status">{D.working}</p>
        : phase === 'error' ? <p className="sb-note" role="alert">{D.loadError}</p>
        : describe.matches.length === 0 ? <p className="sb-note" role="status">{`${D.emptyTitle}. ${D.emptyBody}`}</p>
        : (
          <>
            {describe.reason && <p className="sb-note">{describe.reason}</p>}
            <ul className="sb-rail sb-rail--grid">
              {describe.matches.map(item => (
                <TrendingCard key={`${item.media_type}-${item.id}`} item={item} kind={cards.kindOf(item)} saved={cards.isSaved(item)} onOpen={describe.onOpen} onToggleSave={cards.onToggleSave} art={cards.art} />
              ))}
            </ul>
          </>
        )}
    </section>
  );
}

function StatusButton({ row, busy, onToggleSave }) {
  const title = row.item.title;
  if (row.status === 'watched') return <span className="sb-status sb-status--watched"><Icon name="check" size={14} /><span>{S.watched}</span></span>;
  if (row.status === 'watching') return <span className="sb-status sb-status--watching"><Icon name="play" size={12} filled /><span>{S.watching}</span></span>;
  const saved = row.status === 'want';
  return (
    <button type="button" className="sb-status sb-status--want" onClick={() => onToggleSave(row.item)} disabled={busy} aria-pressed={saved} aria-label={saved ? S.unsave(title) : S.save(title)}>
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
    row.status !== 'watched' && { label: S.seen, onClick: () => actions.onSeen(row.item) },
    row.status === 'want' && { label: S.removeSaved, onClick: () => actions.onToggleSave(row.item) },
  ].filter(Boolean);
  return (
    <li className="sb-row">
      <button type="button" className="sb-row-main" onClick={() => actions.onOpen(row.item)} aria-label={S.open(row.item.title)}>
        <span className="sb-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
        <span className="sb-row-text">
          <span className="sb-row-title">{row.item.title}</span>
          <span className="sb-row-meta">
            <span className="sb-badge"><Icon name={KIND_ICON[row.kind]} size={12} />{S.kindNames[row.kind]}</span>
            {text.meta && <span>{text.meta}</span>}
          </span>
        </span>
      </button>
      <StatusButton row={row} busy={busy} onToggleSave={actions.onToggleSave} />
      {menu.length > 0 && <KebabMenu ariaLabel={S.more(row.item.title)} items={menu} buttonClassName="sb-more" />}
    </li>
  );
}

/**
 * @param {{
 *   query: string,
 *   onQuery: (value: string) => void,
 *   kind: import('@plot/core/searchStageB.js').SearchKindFilter,
 *   onKind: (kind: import('@plot/core/searchStageB.js').SearchKindFilter) => void,
 *   trending: { items: any[], loading: boolean, failed: boolean, retry: () => void },
 *   cards: { kindOf: (item: any) => string, isSaved: (item: any) => boolean, onOpen: (item: any) => void, onToggleSave: (item: any) => void, art: (path: string | null | undefined, size: string) => string | null },
 *   results: null | {
 *     rows: import('@plot/core/searchStageB.js').SearchRow[],
 *     counts: Record<string, number>,
 *     loading: boolean,
 *     searched: boolean,
 *     textFor: (row: any) => { title: string, meta: string, kind?: string, image?: string | null, round?: boolean },
 *     busyKey: string | null,
 *     saveFailed: boolean,
 *     actions: { onOpen: Function, onOpenOther: Function, onToggleSave: Function, onSeen: Function },
 *   },
 *   describe?: null | {
 *     status: 'idle' | 'working' | 'missed' | 'limit' | 'busy' | 'ok',
 *     request: string | null,
 *     phase: string,
 *     matches: any[],
 *     reason: string | null,
 *     left: number | null,
 *     limit: number | null,
 *     history: string[],
 *     premiumPath: string | null,
 *     onSubmit: () => void,
 *     onAgain: (text: string) => void,
 *     onOpen: (item: any) => void,
 *     onSaveSmartList: (() => void) | null,
 *   },
 *   autoFocus?: boolean,
 * }} props  `results` is null until something is typed. `describe` is the typed request ("a funny
 *   movie under 2 hours"); null (signed out, a story) leaves the page a plain title search.
 */
export default function SearchStageBView({ query, onQuery, kind, onKind, trending, cards, results, describe = null, autoFocus = false }) {
  const matches = describe && results ? <Matches describe={describe} cards={cards} /> : null;
  // A described request that also finds no title by name: the matches are the answer, so the
  // "No matches" page stays out of the way.
  const answered = !!describe && (describe.status === 'ok' || describe.status === 'working' || describe.status === 'limit' || describe.status === 'busy');
  const noTitles = !!results && results.rows.length === 0 && results.counts.all === 0;
  // The day's allowance is used: the sentence was a request, not a title, so the chips that
  // would count "Movies 0" and whatever happened to match its words by name stay out of it.
  const limited = describe?.status === 'limit';
  return (
    <div className={`sb-page${results ? ' sb-page--results' : ''}`}>
      <h1 className="sb-heading">{titleForView('search')}</h1>
      <form className="sb-form" role="search" onSubmit={(event) => { event.preventDefault(); describe?.onSubmit(); }}>
        <SearchField value={query} onChange={onQuery} placeholder={S.placeholder} className="sb-field" autoFocus={autoFocus} />
        {describe && <DescribeHint describe={describe} />}
      </form>
      {!limited && <KindChips kind={kind} counts={results && results.searched ? results.counts : null} onKind={onKind} />}
      {matches}

      {!results ? (
        <>
          {describe && <RecentSearches describe={describe} />}
          <Browse trending={trending} kind={kind} onKind={onKind} cards={cards} />
        </>
      ) : limited || (answered && noTitles) ? null : (
        <section className="sb-results" aria-label={S.results} aria-busy={results.loading}>
          {results.saveFailed && <p className="sb-note" role="alert">{S.saveError}</p>}
          {results.rows.length > 0 ? (
            <ul className="sb-list">
              {results.rows.map(row => (
                <ResultRow key={row.key} row={row} text={results.textFor(row)} busy={results.busyKey === row.key} actions={results.actions} art={cards.art} />
              ))}
            </ul>
          ) : results.loading || !results.searched ? (
            <p className="sb-note" role="status">{S.loading}</p>
          ) : (
            results.counts.all > 0
              ? <StateStageB fill title={S.noneOfKind} body={null} action={null} />
              : <StateStageB fill title={S.noMatches(query.trim())} body={describe?.status === 'missed' ? D.notUnderstood : S.noMatchesBody} action={S.clear} onAction={() => onQuery('')} />
          )}
        </section>
      )}
    </div>
  );
}
