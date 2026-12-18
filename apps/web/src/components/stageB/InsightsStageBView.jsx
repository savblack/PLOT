// Insights (Figma "Web / Insights" and "Mobile / Insights"; Stage B). Render
// only: InsightsStageB.jsx owns the data, so Storybook can draw every state.
// Shown at /insights while STAGE_B_ENABLED is on.
//
// Four tiles, how the watching splits by kind, the genres watched most, and
// Premium's cards (which days, compared with your usual, hot takes). A Free
// viewer sees one Premium card in their place; it opens the upgrade sheet.
//
// Mobile: no Stage B Insights screen yet (same figures from @plot/core/insightsStageB.js).
import { INSIGHTS_STAGE_B } from '@plot/core/copy/insightsStageB.js';
import { FREE_PERIODS, INSIGHT_PERIODS } from '@plot/core/insights.js';
import Icon from '../Icon.jsx';
import KebabMenu from '../KebabMenu.jsx';
import './InsightsStageB.css';

const I = INSIGHTS_STAGE_B;
const PERIODS = [INSIGHT_PERIODS.MONTH, INSIGHT_PERIODS.YEAR, INSIGHT_PERIODS.ALL];

function tileValue(tile) {
  if (tile.value == null) return I.none;
  if (tile.id === 'streak') return I.streakDays(tile.value);
  if (tile.id === 'stars') return I.starsValue(tile.value);
  return tile.value;
}

function Bars({ bars, label, wide = false }) {
  return (
    <ul className={`in-bars${wide ? ' in-bars--wide' : ''}`}>
      {bars.map(bar => (
        <li key={bar.id} className="in-bar" aria-label={I.barCount(label(bar.id), bar.count)}>
          <span className="in-bar-label" aria-hidden="true">{label(bar.id)}</span>
          <span className="in-bar-track" aria-hidden="true"><span className="in-bar-fill" style={{ width: `${bar.share * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/**
 * @param {{
 *   period: 'month' | 'year' | 'all',
 *   onPeriod: (period: any) => void,
 *   year: number,
 *   premium: boolean,
 *   summary: ReturnType<typeof import('@plot/core/insightsStageB.js').insightsSummary>,
 *   hasAny: boolean,
 *   loading: boolean,
 *   working?: boolean,
 *   onUnlock: () => void,
 *   onOpen: (take: import('@plot/core/insightsStageB.js').InsightTake) => void,
 *   onFindTitle: () => void,
 *   onImport?: (sourceId: string) => void,
 *   importSources?: Array<{ id: string, name: string }>,
 *   onBack?: (() => void) | null,
 * }} props  `hasAny` says anything at all is logged. `working` says TMDB's details are still arriving, so the figures may grow. `onUnlock` opens the upgrade sheet. `onBack` draws the phone's back arrow.
 */
export default function InsightsStageBView({
  period, onPeriod, year, premium, summary, hasAny, loading, working = false,
  onUnlock, onOpen, onFindTitle, onImport, importSources = [], onBack = null,
}) {
  const periodName = (id) => (id === INSIGHT_PERIODS.YEAR ? I.yearChip(year) : I.periods[id]);
  const locked = (id) => !premium && !FREE_PERIODS.includes(id);
  const { taste } = summary;
  const sentence = [taste.finishRate != null ? I.finishRate(taste.finishRate) : null, taste.line].filter(Boolean).join(' ');
  return (
    <div className="in-page">
      <div className="in-head">
        <div className="in-title">
          {onBack && (
            <button type="button" className="in-back" onClick={onBack} aria-label={I.back}>
              <Icon name="chevronRight" size={22} />
            </button>
          )}
          <h1 className="in-heading">{I.title}</h1>
        </div>
        {hasAny && !loading && (
          <KebabMenu
            ariaLabel={`${I.periodLabel}: ${periodName(period)}`}
            trigger={periodName(period)}
            buttonClassName="in-period"
            items={PERIODS.map(id => ({
              label: periodName(id),
              hint: locked(id) ? I.lockedPeriod(periodName(id)) : undefined,
              checked: period === id,
              onClick: () => (locked(id) ? onUnlock() : onPeriod(id)),
            }))}
          />
        )}
      </div>

      {loading ? (
        <div className="in-tiles" role="status" aria-label={I.loading}>
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="in-tile in-tile--skeleton" />)}
        </div>
      ) : !hasAny ? (
        <section className="in-card in-start">
          <h2 className="in-card-title">{I.start.title}</h2>
          <div className="in-actions">
            <button type="button" className="in-action in-action--primary" onClick={onFindTitle}>{I.start.findTitle}</button>
            {importSources.map(source => (
              <button key={source.id} type="button" className="in-action" onClick={() => onImport?.(source.id)} aria-label={I.start.importFrom(source.name)}>{source.name}</button>
            ))}
          </div>
        </section>
      ) : (
        <>
          <ul className="in-tiles">
            {summary.tiles.map(tile => (
              <li key={tile.id} className="in-tile">
                <span className="in-tile-value">{tileValue(tile)}</span>
                <span className="in-tile-label">{I.tiles[tile.id]}</span>
                {tile.delta != null && <span className="in-tile-delta">{tile.id === 'stars' ? I.deltaStars(tile.delta) : I.deltaTitles(tile.delta)}</span>}
              </li>
            ))}
          </ul>
          {working && <p className="in-working" aria-live="polite">{I.working}</p>}

          {summary.count === 0 ? (
            <section className="in-card in-start">
              <h2 className="in-card-title">{I.periodEmpty(periodName(period))}</h2>
              <div className="in-actions">
                <button type="button" className="in-action in-action--primary" onClick={onFindTitle}>{I.logMore}</button>
              </div>
            </section>
          ) : (
            <div className="in-columns">
              <div className="in-column">
                <section className="in-card" aria-labelledby="in-kinds">
                  <h2 id="in-kinds" className="in-card-title">{I.kindsHeading}</h2>
                  <Bars bars={summary.kindBars} label={(id) => I.kinds[id]} />
                </section>
                {summary.weekdayBars && (
                  <section className="in-card in-card--after" aria-labelledby="in-weekdays">
                    <h2 id="in-weekdays" className="in-card-title">{I.weekdaysHeading}</h2>
                    <Bars bars={summary.weekdayBars} label={(id) => I.weekdays[Number(id)]} wide />
                  </section>
                )}
              </div>
              <div className="in-column">
                <section className="in-card in-card--taste" aria-labelledby="in-taste">
                  <h2 id="in-taste" className="in-card-title">{I.tasteHeading}</h2>
                  {taste.genres.length > 0 && (
                    <ul className="in-tags">{taste.genres.map(genre => <li key={genre.id} className="in-tag">{genre.name}</li>)}</ul>
                  )}
                  <p className="in-sentence">{sentence || I.tasteLocked}</p>
                </section>
                {!premium && (
                  <section className="in-card in-premium" aria-labelledby="in-premium">
                    <div className="in-premium-text">
                      <h2 id="in-premium" className="in-premium-title">{I.premium.title}</h2>
                      <p className="in-premium-body">{I.premium.body}</p>
                    </div>
                    <button type="button" className="in-premium-pill" onClick={onUnlock} aria-label={I.premium.open}>
                      <span>{I.premium.pill}</span>
                      <Icon name="spark" size={11} filled className="in-spark" />
                    </button>
                  </section>
                )}
                {summary.shifts && (
                  <section className="in-card" aria-labelledby="in-usual">
                    <h2 id="in-usual" className="in-card-title">{I.usualHeading}</h2>
                    {summary.shifts.length
                      ? <ul className="in-lines">{summary.shifts.map(line => <li key={line}>{line}</li>)}</ul>
                      : <p className="in-sentence">{I.usualSame}</p>}
                  </section>
                )}
                {summary.takes.length > 0 && (
                  <section className="in-card" aria-labelledby="in-takes">
                    <h2 id="in-takes" className="in-card-title">{I.hotTakesHeading}</h2>
                    <ul className="in-takes">
                      {summary.takes.map(take => (
                        <li key={take.key}>
                          <button type="button" className="in-take" onClick={() => onOpen(take)} aria-label={I.open(take.title)}>
                            <span className="in-take-title">{take.title}</span>
                            <span className="in-take-you">{I.hotTakeYou(take.you)}</span>
                            <span className="in-take-crowd">{I.hotTakeCrowd(take.crowd)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
