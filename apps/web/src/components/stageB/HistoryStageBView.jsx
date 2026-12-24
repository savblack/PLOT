// History (Figma "Web / History" and "Mobile / History"; Stage B). Render
// only: HistoryStageB.jsx owns the data, so Storybook can draw every state.
// Shown at /history.
//
// Kind chips, then one card per month, newest first. A row is a title, what
// kind it is, the day it was watched and the stars it was given. Stars are
// shown, not set: rating happens on the title's own panel, which a row opens.
//
// Mobile: no Stage B History screen yet (same rules from @plot/core/historyStageB.js).
import { useState } from 'react';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { HISTORY_KINDS, HISTORY_MONTHS_STEP, historyStarFills } from '@plot/core/historyStageB.js';
import { ratingToStars } from '@plot/core/ratings.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './HistoryStageB.css';

const H = HISTORY_STAGE_B;
const KIND_ICONS = { movie: 'film', tv: 'tv', anime: 'bolt' };
const STAR = '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2';

function Stars({ rating }) {
  return (
    <span className="hs-stars" role="img" aria-label={H.stars(ratingToStars(rating))}>
      {historyStarFills(rating).map((fill, i) => (
        <svg key={i} viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <polygon className="hs-star-empty" points={STAR} />
          {fill > 0 && <polygon className="hs-star-fill" points={STAR} style={fill < 100 ? { clipPath: `inset(0 ${100 - fill}% 0 0)` } : undefined} />}
        </svg>
      ))}
    </span>
  );
}

function Row({ row, onOpen, art }) {
  const path = art(row);
  return (
    <li>
      <button type="button" className="hs-row" onClick={() => onOpen(row)} aria-label={MEDIA.withShown(H.open(row.title), H.kindNames[row.kind], H.watchedOn(row.day), row.dnf && H.didNotFinish)}>
        <span className="hs-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
        <span className="hs-row-text">
          {/* The spaces keep each part's words apart when the row is read as one string; flex layout does not draw them. */}
          <span className="hs-row-title">{row.title}</span>{' '}
          <span className="hs-row-meta">
            <span className="hs-kind"><Icon name={KIND_ICONS[row.kind]} size={12} />{H.kindNames[row.kind]}</span>{' '}
            <span className="hs-when">{H.watchedOn(row.day)}</span>
            {row.dnf && <>{' '}<span className="hs-when">{H.didNotFinish}</span></>}
          </span>
        </span>
        {row.rating > 0 && <Stars rating={row.rating} />}
      </button>
    </li>
  );
}

/**
 * @param {{
 *   kind: import('@plot/core/historyStageB.js').HistoryKind,
 *   onKind: (kind: any) => void,
 *   months: import('@plot/core/historyStageB.js').HistoryMonth[],
 *   hasAny: boolean,
 *   loading: boolean,
 *   onOpen: (row: import('@plot/core/historyStageB.js').HistoryRow) => void,
 *   onBack?: (() => void) | null,
 *   emptyNudge?: import('react').ReactNode,
 *   art?: (row: import('@plot/core/historyStageB.js').HistoryRow) => string | null,
 * }} props  `hasAny` says the history holds something before the kind chip is applied. `onBack` draws the phone's back arrow. `emptyNudge` stands in for the empty message on an account with nothing logged.
 */
export default function HistoryStageBView({
  kind, onKind, months, hasAny, loading, onOpen, onBack = null, emptyNudge = null,
  art = (row) => (row.posterPath ? posterUrl(row.posterPath, 'w92') : null),
}) {
  // A long history opens on its newest months; the rest are one press away.
  const [shown, setShown] = useState(HISTORY_MONTHS_STEP);
  const empty = hasAny ? H.kindEmpty : H.empty;
  return (
    <div className="hs-page">
      <div className="hs-head">
        <div className="hs-title">
          {onBack && (
            <button type="button" className="hs-back" onClick={onBack} aria-label={H.back}>
              <Icon name="chevronRight" size={22} />
            </button>
          )}
          <h1 className="hs-heading">{H.title}</h1>
        </div>
        <div className="hs-chips" role="radiogroup" aria-label={H.kindsLabel}>
          {HISTORY_KINDS.map(id => (
            <button key={id} type="button" role="radio" aria-checked={kind === id} className={`hs-chip${kind === id ? ' is-on' : ''}`} onClick={() => { setShown(HISTORY_MONTHS_STEP); onKind(id); }}>{H.kinds[id]}</button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="hs-month" role="status" aria-label={H.loading}>
          <span className="hs-skeleton hs-skeleton--heading" />
          <ul className="hs-card">
            {Array.from({ length: 4 }, (_, i) => <li key={i}><span className="hs-row hs-row--skeleton"><span className="hs-thumb" /><span className="hs-skeleton" /></span></li>)}
          </ul>
        </div>
      ) : months.length === 0 ? (
        !hasAny && emptyNudge ? emptyNudge : (
          <div className="hs-empty" role="status">
            <p className="hs-empty-title">{empty.title}</p>
            <p className="hs-empty-body">{empty.body}</p>
          </div>
        )
      ) : (
        <>
          {months.slice(0, shown).map(month => (
            <section key={month.key} className="hs-month" aria-labelledby={`hs-month-${month.key}`}>
              <h2 id={`hs-month-${month.key}`} className="hs-month-heading">{H.monthHeading(month.label, month.finished)}</h2>
              <ul className="hs-card">
                {month.rows.map(row => <Row key={row.key} row={row} onOpen={onOpen} art={art} />)}
              </ul>
            </section>
          ))}
          {months.length > shown && (
            <button type="button" className="hs-more" onClick={() => setShown(n => n + HISTORY_MONTHS_STEP)}>{H.showEarlier}</button>
          )}
        </>
      )}
    </div>
  );
}
