// Calendar (Figma "Web / Calendar" and "Mobile / Calendar"; Stage B). Render
// only: CalendarStageB.jsx owns the data, so Storybook can draw every state.
// Shown at /calendar.
//
// A list of dates by day, a month beside it on desktop (above it on phones),
// and one switch: Upcoming, Released, All.
//
// Mobile: apps/mobile/app/(app)/calendar.tsx (same rules from @plot/core/calendarStageB.js).
import { useRef } from 'react';
import { CALENDAR_STAGE_B } from '@plot/core/copy/calendarStageB.js';
import { CALENDAR_SCOPES, calendarDayLabel, calendarRowText, dayOnOrAfter, monthTitle, monthWeeks } from '@plot/core/calendarStageB.js';
import { titleForView } from '@plot/core/navigation.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import Segmented from '../Segmented.jsx';
import StateStageB, { StateStageBSkeleton } from './StateStageB.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './CalendarStageB.css';

const C = CALENDAR_STAGE_B;
const KIND_ICON = { movie: 'film', tv: 'tv', anime: 'bolt' };
const SCOPE_OPTIONS = CALENDAR_SCOPES.map(value => ({ value, label: C.scopes[value] }));

function Row({ row, todayStr, onOpen, art }) {
  const text = calendarRowText(row, todayStr, C);
  const path = art(row.posterPath, 'w92');
  const body = (
    <>
      <span className="cb-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>
      <span className="cb-row-text">
        {/* The spaces keep each part's words apart when the row is read as one string; flex layout does not draw them. */}
        <span className="cb-row-title">{row.title}</span>{' '}
        <span className="cb-row-sub">{text.sub}</span>
      </span>{' '}
      <span className="cb-row-tags">
        <span className="cb-tag"><Icon name={KIND_ICON[row.kind]} size={12} />{C.kinds[row.kind]}</span>{' '}
        <span className={`cb-tag${text.now ? ' cb-tag--now' : ''}`}>{text.tag}</span>
      </span>
    </>
  );
  // A TV-guide reminder has no title page to open.
  return (
    <li>
      {row.tmdbId == null
        ? <div className="cb-row">{body}</div>
        : <button type="button" className="cb-row" onClick={() => onOpen(row)} aria-label={MEDIA.withShown(C.open(row.title), text.sub, C.kinds[row.kind], text.tag)}>{body}</button>}
    </li>
  );
}

function Month({ month, todayStr, eventDates, onShift, onPick }) {
  const weeks = monthWeeks(month.year, month.month);
  return (
    <section className="cb-month" aria-label={C.month}>
      <div className="cb-month-head">
        <h2 className="cb-month-title" aria-live="polite">{monthTitle(month)}</h2>
        <div className="cb-month-nav">
          <button type="button" onClick={() => onShift(-1)} aria-label={C.previousMonth}><Icon name="chevronRight" size={18} className="cb-flip" /></button>
          <button type="button" onClick={() => onShift(1)} aria-label={C.nextMonth}><Icon name="chevronRight" size={18} /></button>
        </div>
      </div>
      <table className="cb-grid">
        <thead>
          <tr>{C.weekdays.map((letter, i) => <th key={i} scope="col" abbr={C.weekdayNames[i]}>{letter}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((ds, d) => (
                <td key={d}>
                  {ds && (
                    <button
                      type="button"
                      className={`cb-day${ds === todayStr ? ' is-today' : ''}${eventDates.has(ds) ? ' has-events' : ''}`}
                      onClick={() => onPick(ds)}
                      aria-label={C.goTo(calendarDayLabel(ds, todayStr))}
                      aria-current={ds === todayStr ? 'date' : undefined}
                    >
                      {Number(ds.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * @param {{
 *   scope: import('@plot/core/calendarStageB.js').CalendarScope,
 *   onScope: (scope: import('@plot/core/calendarStageB.js').CalendarScope) => void,
 *   days: { ds: string, rows: import('@plot/core/calendarStageB.js').CalendarRow[] }[],
 *   loading: boolean,
 *   todayStr: string,
 *   month: { year: number, month: number },
 *   onShiftMonth: (step: number) => void,
 *   onOpen: (row: import('@plot/core/calendarStageB.js').CalendarRow) => void,
 *   onEmptyAction?: (() => void) | null,
 *   failed?: boolean,
 *   onRetry?: (() => void) | null,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props
 */
export default function CalendarStageBView({ scope, onScope, days, loading, todayStr, month, onShiftMonth, onOpen, onEmptyAction = null, failed = false, onRetry = null, art = (path, size) => (path ? posterUrl(path, size) : null) }) {
  const listRef = useRef(null);
  const eventDates = new Set(days.map(day => day.ds));
  // An empty day lands on the next day that has something.
  const pickDay = (ds) => {
    const target = dayOnOrAfter(days, ds);
    if (!target) return;
    const el = listRef.current?.querySelector(`[data-day="${target}"]`);
    el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  };
  const empty = scope === 'released' ? C.releasedEmpty : C.empty;
  return (
    <div className="cb-page">
      <div className="cb-head">
        <h1 className="cb-heading">{titleForView('calendar')}</h1>
        <Segmented options={SCOPE_OPTIONS} value={scope} onChange={onScope} ariaLabel={C.scopeLabel} className="cb-scope" />
      </div>
      <div className="cb-body">
        <div className="cb-list" ref={listRef} aria-busy={loading}>
          {loading ? (
            <StateStageBSkeleton kind="rows" label={C.loading} />
          ) : failed ? (
            <StateStageB kind="error" fill onAction={onRetry} />
          ) : days.length === 0 ? (
            // "See what's coming" leads away from an empty Upcoming; Released has nowhere to send them.
            <StateStageB fill title={empty.title} body={empty.body} action={scope === 'released' ? null : C.emptyAction} onAction={onEmptyAction} />
          ) : days.map(day => (
            <section key={day.ds} className="cb-daygroup" data-day={day.ds} tabIndex={-1} aria-labelledby={`cb-day-${day.ds}`}>
              <h2 id={`cb-day-${day.ds}`} className={`cb-daylabel${day.ds === todayStr ? ' is-today' : ''}`}>
                {day.ds === todayStr ? C.today(calendarDayLabel(day.ds, todayStr)) : calendarDayLabel(day.ds, todayStr)}
              </h2>
              <ul className="cb-rows">
                {day.rows.map(row => <Row key={row.key} row={row} todayStr={todayStr} onOpen={onOpen} art={art} />)}
              </ul>
            </section>
          ))}
        </div>
        <Month month={month} todayStr={todayStr} eventDates={eventDates} onShift={onShiftMonth} onPick={pickDay} />
      </div>
    </div>
  );
}
