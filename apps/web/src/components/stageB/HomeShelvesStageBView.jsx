// The part of Stage B Home under "Out this week" for returning accounts
// (Figma "Proposal / Web Home"): Library, Top TV, On this day, Movies of the
// moment, Top 20, Now on streaming, This week on your calendar, Most
// anticipated and Top 10 by platform. Render only: HomeShelvesStageB.jsx owns
// the data. Panel buttons are round icon buttons on the right of the panel,
// like the For You screens, so the panel's own width carries the content.
//
// Mobile: apps/mobile/components/stageB/HomeShelvesStageB.tsx (the same
// sections and the same words from @plot/core/copy/homeStageB.js).
import { useState } from 'react';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { posterUrl, logoUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { Cover, PosterCard, ShelfHeader } from './HomeStageBView.jsx';
import './HomeShelvesStageB.css';

const P = HOME_STAGE_B.page;

function RoundButton({ icon, label, onClick, filled = false, disabled = false }) {
  return (
    <button type="button" className={`hs-round${filled ? ' is-on' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon name={icon} size={20} />
    </button>
  );
}

// A day with nothing out gets a small drawing and a light line instead of a bare box: a
// moon, popcorn or a sofa, by weekday. Flat, one colour, no extra weight on the page.
const FREE_ART = [
  <path key="moon" d="M24 10a11 11 0 1 0 10 15.5A13 13 0 0 1 24 10Z" />,
  <g key="corn"><path d="M14 22h20l-3 16H17z" /><path d="M16 22a5 5 0 0 1 3-8 5 5 0 0 1 10 0 5 5 0 0 1 3 8" /></g>,
  <g key="sofa"><path d="M10 26v-3a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v3" /><path d="M8 26h32v8H8z" /><path d="M12 34v3M36 34v3" /></g>,
];

function FreeDay({ index }) {
  return (
    <span className="hs-day-card hs-day-card--empty">
      <span className="hs-day-poster hs-day-poster--free" aria-hidden="true">
        <svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{FREE_ART[index % FREE_ART.length]}</svg>
      </span>
      <span className="hs-day-title">{P.week.freeDays[index % P.week.freeDays.length]}</span>
    </span>
  );
}

function Rail({ children }) {
  return <div className="hs-rail">{children}</div>;
}

function PosterShelf({ id, title, sub, items, cards }) {
  if (!items.length) return null;
  return (
    <section className="hb-shelf" aria-labelledby={id}>
      <ShelfHeader id={id} title={title} sub={sub} />
      <ul className="hb-rail">
        {items.map(({ item, kind, meta }) => (
          <PosterCard key={`${item.media_type}-${item.id}`} item={item} kind={kind} meta={meta} saved={cards.isSaved(item)} onOpen={cards.onOpen} onToggleSave={cards.onToggleSave} />
        ))}
      </ul>
    </section>
  );
}

function LibraryPanel({ library }) {
  return (
    <section className="hb-shelf" aria-labelledby="hs-library">
      <ShelfHeader id="hs-library" title={P.saved.title} sub={P.saved.sub(library.count)} seeAll={library.seeAll} onSeeAll={library.onOpen} />
      <div className="hs-panel">
        <div className="hs-fan" aria-hidden="true">
          {library.posters.map((path, i) => (
            <span key={`${path}-${i}`} className="hs-fan-poster" style={{ zIndex: 3 - i }}>
              <img src={posterUrl(path, 'w185')} alt="" loading="lazy" />
            </span>
          ))}
        </div>
        <div className="hs-copy">
          <h3 className="hs-heading">{P.saved.heading}</h3>
          <p className="hs-body">{P.saved.body(library.count)}</p>
        </div>
        <Rail>
          <RoundButton icon="chevronRight" label={P.saved.open} onClick={library.onOpen} filled />
          <RoundButton icon="upload" label={P.share} onClick={library.onShare} />
        </Rail>
      </div>
    </section>
  );
}

function OnThisDayPanel({ day }) {
  return (
    <section className="hb-shelf" aria-labelledby="hs-otd">
      <ShelfHeader id="hs-otd" title={P.badges.onThisDay} sub={day.sub} />
      <div className="hs-panel">
        <button type="button" className="hs-poster-open" onClick={day.onOpen} aria-label={HOME_STAGE_B.forYou.open(day.title)}>
          <Cover path={day.posterPath} title={day.title} kind={day.kind} size="w342" />
        </button>
        <div className="hs-copy">
          <p className="hb-eyebrow hb-eyebrow--accent">{day.kind}</p>
          <h3 className="hs-heading">{day.title}</h3>
          {day.line && <p className="hs-body">{day.line}</p>}
        </div>
        <Rail>
          <RoundButton icon={day.saved ? 'check' : 'bookmark'} label={day.saved ? HOME_STAGE_B.unsave(day.title) : HOME_STAGE_B.save(day.title)} onClick={day.onSave} filled disabled={day.saved} />
          <RoundButton icon="upload" label={P.share} onClick={day.onShare} />
        </Rail>
      </div>
    </section>
  );
}

function CalendarPanel({ week }) {
  return (
    <section className="hb-shelf" aria-labelledby="hs-week">
      <ShelfHeader id="hs-week" title={P.week.title} sub={P.week.sub} seeAll={week.seeAll} onSeeAll={week.onOpenCalendar} />
      <div className="hs-panel hs-panel--week">
        <ol className="hs-days">
          {week.days.map((day, index) => (
            <li key={day.key} className={`hs-day${day.today ? ' is-today' : ''}`}>
              <span className="hs-day-label">{day.label}</span>
              {day.card ? (
                <button type="button" className="hs-day-card" onClick={() => week.onOpen(day.card)} aria-label={HOME_STAGE_B.forYou.open(day.card.title)}>
                  <span className="hs-day-poster">
                    {day.card.posterPath ? <img src={posterUrl(day.card.posterPath, 'w185')} alt="" loading="lazy" /> : <span className="hs-day-bare">{day.card.title}</span>}
                  </span>
                  <span className="hs-day-title">{day.card.title}</span>
                </button>
              ) : (
                <FreeDay index={index} />
              )}
            </li>
          ))}
        </ol>
        <Rail>
          <RoundButton icon="bell" label={week.reminderOn ? P.reminderSet : P.remind} onClick={week.onRemind} filled disabled={week.reminderBusy} />
          {week.next && (
            <RoundButton icon={week.nextSaved ? 'check' : 'bookmark'} label={HOME_STAGE_B.save(week.next.title)} onClick={week.onSave} disabled={week.nextSaved} />
          )}
          {week.next && <RoundButton icon="upload" label={P.share} onClick={week.onShare} />}
        </Rail>
      </div>
      {week.status && <p className="hs-status" role="status">{week.status}</p>}
    </section>
  );
}

function ChartPanel({ platforms, onOpen }) {
  const [pick, setPick] = useState(0);
  const [kind, setKind] = useState('tv');
  if (!platforms.length) return null;
  const platform = platforms[Math.min(pick, platforms.length - 1)];
  // A platform with only one kind of chart shows that one.
  const effective = platform[kind].length ? kind : kind === 'tv' ? 'movies' : 'tv';
  const rows = platform[effective].slice(0, 10);
  return (
    <section className="hb-shelf" aria-labelledby="hs-charts">
      <ShelfHeader id="hs-charts" title={P.charts.title} sub={P.charts.sub} />
      <div className="hs-panel hs-panel--chart">
        <div className="hs-chart-top">
          <div className="hs-platforms" role="radiogroup" aria-label={P.charts.title}>
            {platforms.map((p, i) => (
              <button key={p.key} type="button" role="radio" aria-checked={i === pick} aria-label={p.name} className={`hs-platform${i === pick ? ' is-on' : ''}`} onClick={() => setPick(i)}>
                {p.logo_path ? <img src={logoUrl(p.logo_path, 'w92')} alt="" /> : <span>{p.name.charAt(0)}</span>}
              </button>
            ))}
          </div>
          <div className="hs-segment" role="tablist">
            {['tv', 'movies'].map(k => (
              <button key={k} type="button" role="tab" aria-selected={effective === k} className={`hs-segment-btn${effective === k ? ' is-on' : ''}`} onClick={() => setKind(k)}>
                {k === 'tv' ? P.charts.tv : P.charts.movies}
              </button>
            ))}
          </div>
        </div>
        <ol className="hs-chart-rows">
          {rows.map((row, i) => {
            const rank = row._rank ?? i + 1;
            return (
              <li key={`${row.media_type}-${row.id}`}>
                <button type="button" className="hs-chart-row" onClick={() => onOpen(row)} aria-label={HOME_STAGE_B.forYou.open(row.title)}>
                  <span className={`hs-rank${rank <= 3 ? ' is-top' : ''}`}>{rank}</span>
                  <span className="hs-chart-poster">{row.poster_path && <img src={posterUrl(row.poster_path, 'w92')} alt="" loading="lazy" />}</span>
                  <span className="hs-chart-text">
                    <span className="hs-chart-title">{row.title}</span>
                    <span className="hs-chart-sub">{P.charts.rowSub(row.media_type === 'tv' ? P.charts.tv : P.charts.movie)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/**
 * @param {{
 *   library: null | { count: number, posters: string[], seeAll: string, onOpen: () => void, onShare: () => void },
 *   shelves: { topTv: any[], cinema: any[], weekly: any[], streaming: any[], anticipated: any[] },
 *   onThisDay: null | object,
 *   week: object,
 *   platforms: any[],
 *   cards: { isSaved: (item: any) => boolean, onOpen: (item: any) => void, onToggleSave: (item: any) => void },
 *   onOpenTitle: (item: any) => void,
 * }} props  Each shelf item is `{ item, kind, meta }`.
 */
export default function HomeShelvesStageBView({ library, shelves, onThisDay, week, platforms, cards, onOpenTitle }) {
  return (
    <>
      {library && <LibraryPanel library={library} />}
      <PosterShelf id="hs-top-tv" title={P.topTv.title} sub={P.topTv.sub} items={shelves.topTv} cards={cards} />
      {onThisDay && <OnThisDayPanel day={onThisDay} />}
      <PosterShelf id="hs-cinema" title={P.cinema.title} sub={P.cinema.sub} items={shelves.cinema} cards={cards} />
      <PosterShelf id="hs-weekly" title={P.weekly.title} sub={P.weekly.sub} items={shelves.weekly} cards={cards} />
      <PosterShelf id="hs-streaming" title={P.streaming.title} sub={P.streaming.sub} items={shelves.streaming} cards={cards} />
      <CalendarPanel week={week} />
      <PosterShelf id="hs-anticipated" title={P.anticipated.title} sub={P.anticipated.sub} items={shelves.anticipated} cards={cards} />
      <ChartPanel platforms={platforms} onOpen={onOpenTitle} />
    </>
  );
}
