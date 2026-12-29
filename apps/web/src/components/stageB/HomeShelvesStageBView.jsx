// The part of Stage B Home under "Out this week" for returning accounts
// (Figma "Proposal / Web Home"): Library, Top TV, On this day, In the news,
// Movies of the moment, Top 20, Now on streaming, This week on your calendar,
// Most anticipated and Top 10 by platform. Render only: HomeShelvesStageB.jsx owns
// the data. Panel buttons are round icon buttons on the right of the panel,
// like the For You screens, so the panel's own width carries the content.
//
// Mobile: apps/mobile/components/stageB/HomeShelvesStageB.tsx (the same
// sections and the same words from @plot/core/copy/homeStageB.js).
import { useEffect, useRef, useState } from 'react';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { HOME_STAGE_B_SHELVES } from '@plot/core/homeLayout.js';
import { NEWS } from '@plot/core/copy/news.js';
import { posterUrl, logoUrl, backdropUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { Cover, PosterCard, ShelfHeader } from './HomeStageBView.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './HomeShelvesStageB.css';

const P = HOME_STAGE_B.page;
const DEFAULT_SLOTS = HOME_STAGE_B_SHELVES;

function RoundButton({ icon, label, onClick, filled = false, disabled = false }) {
  return (
    <button type="button" className={`hs-round${filled ? ' is-on' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon name={icon} size={20} />
    </button>
  );
}

// A day with nothing out asks for something: tapping it lists what is coming out that day
// to save (HomeShelvesStageB.jsx opens the list).
function FreeDay({ label, past, onAdd }) {
  // A day that has gone has nothing left to add. Nor has any day when the
  // account cannot save (movies and TV read-only on its free plan): no onAdd.
  if (past || !onAdd) {
    return (
      <span className="hs-day-card hs-day-card--empty hs-day-card--past">
        <span className="hs-day-poster hs-day-poster--free" aria-hidden="true"><span className="hs-free-line">{P.week.nothingOut}</span></span>
      </span>
    );
  }
  return (
    <button type="button" className="hs-day-card hs-day-card--empty" onClick={onAdd} aria-label={P.week.addOneFor(label)}>
      <span className="hs-day-poster hs-day-poster--free" aria-hidden="true">
        <span className="hs-free-plus"><Icon name="plus" size={20} strokeWidth={2.25} /></span>
        <span className="hs-free-line">{P.week.nothingOut}</span>
      </span>
      <span className="hs-day-title">{P.week.addOne}</span>
    </button>
  );
}

function Rail({ children }) {
  return <div className="hs-rail">{children}</div>;
}

function PosterShelf({ id, title, sub, items, cards, className = '', note = '' }) {
  if (!items.length) return null;
  return (
    <section className={`hb-shelf${className}`} aria-labelledby={id}>
      <ShelfHeader id={id} title={title} sub={sub} />
      <ul className="hb-rail">
        {items.map(({ item, kind, meta }) => (
          <PosterCard key={`${item.media_type}-${item.id}`} item={item} kind={kind} meta={meta} saved={cards.isSaved(item)} onOpen={cards.onOpen} onToggleSave={cards.onToggleSave} />
        ))}
      </ul>
      {note && <p className="hs-shelf-note">{note}</p>}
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
        <button type="button" className="hs-poster-open" onClick={day.onOpen} aria-label={MEDIA.withShown(HOME_STAGE_B.forYou.open(day.title), day.kind)}>
          <Cover path={day.posterPath} title={day.title} size="w342" />
        </button>
        <div className="hs-copy">
          <p className="hb-eyebrow hb-eyebrow--accent">{day.kind}</p>
          <h3 className="hs-heading">{day.title}</h3>
          {day.line && <p className="hs-body">{day.line}</p>}
        </div>
        <Rail>
          {day.onSave && <RoundButton icon={day.saved ? 'check' : 'bookmark'} label={day.saved ? HOME_STAGE_B.unsave(day.title) : HOME_STAGE_B.save(day.title)} onClick={day.onSave} filled disabled={day.saved} />}
          <RoundButton icon="upload" label={P.share} onClick={day.onShare} />
        </Rail>
      </div>
    </section>
  );
}

// In the news: the publication's own headline and a link straight to its
// article, which opens in a new tab so Home stays where it was. The artwork
// is Plot's, for the title the story is about, and opens that title here.
// `onSeen` is called once, when half the shelf has scrolled on screen.
// Home's "In the news" unless told otherwise: the profile's Reading list passes its own heading.
export function NewsShelf({ posts, id = 'hs-news', title = NEWS.title, sub = NEWS.sub, onSeen }) {
  const shelfRef = useRef(null);
  const shown = posts.length > 0;
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shown || !onSeen || !shelf || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      onSeen();
    }, { threshold: 0.5 });
    observer.observe(shelf);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onSeen is a new function each render; the shelf is watched once
  }, [shown]);
  if (!shown) return null;
  return (
    <section ref={shelfRef} className="hb-shelf" aria-labelledby={id}>
      <ShelfHeader id={id} title={title} sub={sub} />
      <ul className="hb-rail">
        {posts.map(post => (
          <li key={post.key} className="hs-news-post">
            {/* Save, Share and Read sit on the artwork, an icon over its word (Savannah, 29 Dec
                2026). Beside the artwork's own button, not inside it. */}
            <div className="hs-news-frame">
              <button type="button" className="hs-news-art" onClick={post.onOpenTitle} aria-label={HOME_STAGE_B.feed.open(post.title)}>
                {post.backdropPath
                  ? <img src={backdropUrl(post.backdropPath)} alt="" loading="lazy" />
                  : post.posterPath
                    ? <Cover path={post.posterPath} title={post.title} size="w342" />
                    // TMDB has no picture for some titles that are only announced: the title's name stands in.
                    : <span className="hs-news-noart">{post.title}</span>}
              </button>
              <span className="hs-news-rail">
                {post.onToggleSave && (
                  <button type="button" className="hs-news-act" onClick={post.onToggleSave} aria-pressed={!!post.saved} aria-label={post.saved ? NEWS.unsave(post.headline) : NEWS.save(post.headline)}>
                    <Icon name="bookmark" size={18} strokeWidth={1.9} filled={!!post.saved} />
                    <span>{post.saved ? HOME_STAGE_B.feed.saved : HOME_STAGE_B.feed.save}</span>
                  </button>
                )}
                {post.onShare && (
                  <button type="button" className="hs-news-act" onClick={post.onShare} aria-label={NEWS.share(post.headline)}>
                    <Icon name="upload" size={18} strokeWidth={1.9} />
                    <span>{HOME_STAGE_B.feed.share}</span>
                  </button>
                )}
                {/* Read, with an arrow out of Plot. A real link, in a new tab so Home stays where it was.
                    No noreferrer: the publication may see that the reader came from Plot. */}
                <a className="hs-news-act" href={post.url} target="_blank" rel="noopener" onClick={post.onRead} aria-label={NEWS.opens(post.headline, post.source)}>
                  <Icon name="arrowUpRight" size={18} strokeWidth={1.9} />
                  <span>{NEWS.read}</span>
                </a>
              </span>
            </div>
            <p className="hb-eyebrow">{post.source}</p>
            <h3 className="hs-news-headline">{post.headline}</h3>
            <p className="hs-news-meta">{post.meta}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CalendarPanel({ week }) {
  return (
    <section className="hb-shelf" aria-labelledby="hs-week">
      <ShelfHeader id="hs-week" title={P.week.title} sub={P.week.sub} seeAll={week.seeAll} onSeeAll={week.onOpenCalendar} />
      <div className="hs-panel hs-panel--week">
        <ol className="hs-days">
          {week.days.map(day => (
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
                <FreeDay label={day.label} past={day.past} onAdd={week.onAdd ? () => week.onAdd(day) : null} />
              )}
            </li>
          ))}
        </ol>
        <Rail>
          <RoundButton icon="bell" label={week.reminderOn ? P.reminderSet : P.remind} onClick={week.onRemind} filled disabled={week.reminderBusy} />
          {week.next && week.onSave && (
            <RoundButton icon={week.nextSaved ? 'check' : 'bookmark'} label={HOME_STAGE_B.save(week.next.title)} onClick={week.onSave} disabled={week.nextSaved} />
          )}
          {week.next && <RoundButton icon="upload" label={P.share} onClick={week.onShare} />}
        </Rail>
      </div>
      {week.status && <p className="hs-status" role="status">{week.status}</p>}
    </section>
  );
}

function ChartPanel({ platforms, onOpen, onPickServices }) {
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
        {/* Until services are picked: says what is showing and offers the picker. */}
        {onPickServices && (
          <div className="hs-chart-foot">
            <p>{P.charts.customize.body}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={onPickServices}>{P.charts.customize.action}</button>
          </div>
        )}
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
 *   cards: { isSaved: (item: any) => boolean, onOpen: (item: any) => void, onToggleSave: ((item: any) => void) | null },
 *   onOpenTitle: (item: any) => void,
 *   slots?: (string | null)[],
 *   onCustomize?: () => void,
 *   pinned?: { key: string, label: string, empty: string, items: any[] }[],
 *   news?: { key: string, source: string, headline: string, meta: string, url: string, title: string,
 *     backdropPath: string | null, posterPath: string | null, onRead: () => void, onOpenTitle: () => void }[],
 *   onNewsSeen?: () => void,
 * }} props  Each shelf item is `{ item, kind, meta }`. `slots` says which movable
 *   shelf (weekly, streaming, anticipated, platforms) fills each movable place
 *   in order, null for a hidden one (@plot/core/homeLayout.js stageBShelfSlots).
 */
export default function HomeShelvesStageBView({ library, shelves, onThisDay, week, platforms, cards, onOpenTitle, slots = DEFAULT_SLOTS, pinned = [], news = [], onNewsSeen = undefined, onCustomize, onPickServices = undefined }) {
  const movable = {
    weekly: <PosterShelf key="weekly" id="hs-weekly" title={P.weekly.title} sub={P.weekly.sub} items={shelves.weekly} cards={cards} />,
    streaming: <PosterShelf key="streaming" id="hs-streaming" title={P.streaming.title} sub={P.streaming.sub} items={shelves.streaming} cards={cards} />,
    anticipated: <PosterShelf key="anticipated" id="hs-anticipated" title={P.anticipated.title} sub={P.anticipated.sub} items={shelves.anticipated} cards={cards} note={cards.onToggleSave ? P.anticipated.note : ''} />,
    platforms: <ChartPanel key="platforms" platforms={platforms} onOpen={onOpenTitle} onPickServices={onPickServices} />,
  };
  const at = (i) => (slots[i] ? movable[slots[i]] : null);
  return (
    <>
      {pinned.map(shelf => (shelf.items.length ? (
        <PosterShelf key={shelf.key} id={`hs-pin-${shelf.key}`} title={shelf.label} items={shelf.items} cards={cards} className=" hs-pinned" />
      ) : (
        <section key={shelf.key} className="hb-shelf hs-pinned" aria-labelledby={`hs-pin-${shelf.key}`}>
          <ShelfHeader id={`hs-pin-${shelf.key}`} title={shelf.label} />
          <p className="hs-status">{shelf.empty}</p>
        </section>
      )))}
      {library && <LibraryPanel library={library} />}
      <PosterShelf id="hs-top-tv" title={P.topTv.title} sub={P.topTv.sub} items={shelves.topTv} cards={cards} />
      {onThisDay && <OnThisDayPanel day={onThisDay} />}
      <NewsShelf posts={news} onSeen={onNewsSeen} />
      <PosterShelf id="hs-cinema" title={P.cinema.title} sub={P.cinema.sub} items={shelves.cinema} cards={cards} />
      {at(0)}
      {at(1)}
      <CalendarPanel week={week} />
      {at(2)}
      {at(3)}
      {/* The whole page's setting, so it sits under the whole page and says so
          (Savannah, 28 Dec 2026; the same place and name as on iPhone). */}
      {onCustomize && (
        <div className="hs-customize">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCustomize}>{DISCOVER_VIEW.customize.title}</button>
        </div>
      )}
    </>
  );
}
