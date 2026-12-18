// For You (Figma "Web / For You" 1 to 6 and "Mobile / For You"; issue #1872):
// one pick at a time, with the reason it was picked. Render only:
// ForYouStageB.jsx owns the data, so Storybook can draw every state. Shown at
// /for-you while STAGE_B_ENABLED is on.
//
// Desktop: media chips on the left, the pick in the middle with its actions
// beside it, and "Why this pick", "Your taste so far" and "Coming up" on the
// right. Phones: the chips run across the top of the pick and the actions sit
// on it.
//
// Mobile: apps/mobile/app/(app)/for-you.tsx (same rules from @plot/core/forYou.js).
import { useEffect, useRef } from 'react';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { FOR_YOU_FILTERS, FOR_YOU_PREMIUM_CONTROLS, isPersonalPick } from '@plot/core/forYou.js';
import { titleForView } from '@plot/core/navigation.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import './ForYou.css';

const F = FOR_YOU;
const STARS = [1, 2, 3, 4, 5];

function reasonLine(reason) {
  if (reason.type === 'watched') return F.reason.watched(reason.title, reason.stars);
  if (reason.type === 'saved') return F.reason.saved(reason.titles);
  return F.reason.trending(reason.kind);
}
function whyLine(reason) {
  if (reason.type === 'watched') return F.why.watched(reason.title, reason.stars);
  if (reason.type === 'saved') return F.why.saved(reason.titles);
  return F.why.trending(reason.kind);
}

function LockedChip({ control, onOpen }) {
  return (
    <button type="button" className={`fy-chip fy-chip--locked fy-chip--${control}`} onClick={() => onOpen(control)} aria-label={F.controlLocked(F.controls[control])}>
      <span>{F.controls[control]}</span>
      <Icon name="spark" size={12} filled className="fy-spark" />
    </button>
  );
}

function Filters({ feed, premium, onControl }) {
  return (
    <aside className="fy-side" aria-label={F.mediaLabel}>
      <h1 className="fy-heading">{titleForView('for-you')}</h1>
      <p className="fy-label" id="fy-media-label">{F.mediaLabel}</p>
      <div className="fy-filters" role="radiogroup" aria-labelledby="fy-media-label">
        {FOR_YOU_FILTERS.map(id => (
          <button key={id} type="button" role="radio" aria-checked={feed.filter === id} className={`fy-chip${feed.filter === id ? ' is-on' : ''}`} onClick={() => feed.setFilter(id)}>
            {F.filters[id]}
          </button>
        ))}
      </div>
      {!premium && (
        <>
          <p className="fy-label fy-label--more">{F.moreControl}</p>
          <div className="fy-filters fy-filters--more">
            {FOR_YOU_PREMIUM_CONTROLS.filter(c => c !== 'sources').map(c => <LockedChip key={c} control={c} onOpen={onControl} />)}
          </div>
        </>
      )}
    </aside>
  );
}

function RateBox({ feed, title }) {
  const stars = feed.state.stars ?? 0;
  return (
    <div className="fy-box" role="group" aria-label={F.rate.group(title)}>
      <p className="fy-box-title">{stars ? F.rate.done : F.rate.ask}</p>
      <div className="fy-stars">
        {STARS.map(n => (
          <button key={n} type="button" className={`fy-star${n <= stars ? ' is-on' : ''}`} aria-pressed={n === stars} aria-label={F.rate.star(n)} onClick={() => feed.rate(n)}>
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z" fill={n <= stars ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          </button>
        ))}
      </div>
    </div>
  );
}

function HiddenBox({ feed }) {
  const less = feed.state.less ?? {};
  const noted = less.genre != null || less.kind != null;
  return (
    <div className="fy-box">
      <div className="fy-box-head">
        <p className="fy-box-title">{F.hidden.title}</p>
        <button type="button" className="fy-undo" onClick={feed.undoNotForMe}>{F.undo}</button>
      </div>
      <p className="fy-box-body" role="status">{noted ? F.hidden.noted : F.hidden.body}</p>
      <div className="fy-box-chips">
        {feed.chips?.genre && (
          <button type="button" className={`fy-chip${less.genre != null ? ' is-on' : ''}`} aria-pressed={less.genre != null} onClick={() => feed.askLess('genre')}>{F.hidden.lessGenre(feed.chips.genre.name)}</button>
        )}
        {feed.chips && (
          <button type="button" className={`fy-chip${less.kind != null ? ' is-on' : ''}`} aria-pressed={less.kind != null} onClick={() => feed.askLess('kind')}>{F.hidden.fewerKind(feed.chips.kind)}</button>
        )}
      </div>
    </div>
  );
}

function WantButton({ feed, title }) {
  const { state } = feed;
  return (
    <button type="button" className={`fy-btn ${state.saved ? 'fy-btn--plain' : 'fy-btn--accent'}`} onClick={state.saved ? feed.undoWant : feed.want} disabled={feed.busy} aria-pressed={!!state.saved} aria-label={state.saved ? undefined : F.wantLabel(title)}>
      <Icon name={state.saved ? 'check' : 'bookmark'} size={18} />
      <span>{state.saved ? F.saved : F.want}</span>
    </button>
  );
}

// Beside the pick on desktop.
function Actions({ feed, title }) {
  const { state } = feed;
  if (state.hidden) return <div className="fy-actions" />;
  return (
    <div className="fy-actions">
      <WantButton feed={feed} title={title} />
      <button type="button" className="fy-btn fy-btn--plain" onClick={feed.seen} disabled={feed.busy || !!state.seen} aria-label={F.seenLabel(title)}>
        <Icon name="check" size={18} />
        <span>{F.seen}</span>
      </button>
      <button type="button" className="fy-btn fy-btn--quiet" onClick={feed.notForMe} aria-label={F.notForMeLabel(title)}>
        <Icon name="close" size={18} />
        <span>{F.notForMe}</span>
      </button>
    </div>
  );
}

// On the pick itself on phones, where there is no room beside it.
function RoundActions({ feed, title }) {
  return (
    <div className="fy-round">
      <button type="button" onClick={feed.seen} disabled={feed.busy} aria-label={F.seenLabel(title)}>
        <span className="fy-round-icon"><Icon name="check" size={20} /></span>
        <span>{F.seen}</span>
      </button>
      <button type="button" onClick={feed.notForMe} aria-label={F.notForMeLabel(title)}>
        <span className="fy-round-icon"><Icon name="close" size={20} /></span>
        <span>{F.notForMe}</span>
      </button>
    </div>
  );
}

function Pick({ feed, kinds, meta, overview, showPersonal, onOpen, art }) {
  const { current: card, state } = feed;
  const title = card.item.title;
    const poster = art(card.item.poster_path, 'w780');
  const quiet = state.seen || state.hidden;
  return (
    <article className="fy-card" aria-labelledby="fy-card-title">
      {poster && <img className="fy-card-art" src={poster} alt="" />}
      <div className="fy-card-scrim" aria-hidden="true" />
      {feed.toast && (
        <p className="fy-toast" role="status">
          <span>{F.savedToast}</span>
          <button type="button" className="fy-undo" onClick={feed.undoWant}>{F.undo}</button>
        </p>
      )}
      {!feed.toast && showPersonal && (
        <p className="fy-toast fy-toast--note"><Icon name="forYou" size={14} className="fy-toast-icon" /><span>{F.personal}</span></p>
      )}
      <div className="fy-card-body">
        <p className="fy-kind">{kinds[card.kind]}</p>
        <h2 id="fy-card-title" className="fy-title">
          <button type="button" onClick={() => onOpen(card.item)} aria-label={F.open(title)}>{title}</button>
        </h2>
        {!quiet && meta.length > 0 && <p className="fy-meta">{meta.join(' · ')}</p>}
        {!quiet && overview && <p className="fy-overview">{overview}</p>}
        {!quiet && <p className="fy-reason"><Icon name="forYou" size={14} /><span>{reasonLine(card.reason)}</span></p>}
        {state.seen && !state.hidden && <RateBox feed={feed} title={title} />}
        {state.hidden && <HiddenBox feed={feed} />}
        {feed.saveFailed && <p className="fy-error" role="alert">{F.saveError}</p>}
        {!quiet && <div className="fy-card-actions"><WantButton feed={feed} title={title} /></div>}
      </div>
      {!quiet && <RoundActions feed={feed} title={title} />}
    </article>
  );
}

function Message({ icon, title, body, action, onAction, primary = false }) {
  return (
    <div className="fy-message">
      {icon && <span className="fy-message-icon"><Icon name={icon} size={20} /></span>}
      <h2 className="fy-message-title">{title}</h2>
      {body && <p className="fy-message-body">{body}</p>}
      {action && <button type="button" className={`fy-btn fy-btn--small ${primary ? 'fy-btn--accent' : 'fy-btn--plain'}`} onClick={onAction}>{action}</button>}
    </div>
  );
}

/**
 * @param {{
 *   feed: ReturnType<typeof import('@plot/core/useForYou.js').useForYou>,
 *   kinds: Record<'movie' | 'tv' | 'anime', string>,
 *   meta: string[],
 *   overview: string,
 *   taste: { tags: string[], saved: number, rated: number, skipped: number },
 *   premium: boolean,
 *   showPersonal: boolean,
 *   onOpen: (item: any) => void,
 *   onControl: (control: string) => void,
 *   onHome: () => void,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props  `art` turns a poster path into an address; stories pass one that draws nothing.
 */
export default function ForYouView({ feed, kinds, meta, overview, taste, premium, showPersonal, onOpen, onControl, onHome, art = posterUrl }) {
  const { next, previous, hasNext, hasPrevious } = feed;

  // Arrow keys move through the picks, unless the viewer is typing or a dialog is open.
  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const el = /** @type {HTMLElement | null} */ (event.target);
      if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')) return;
      if (event.key === 'ArrowDown' && hasNext) { event.preventDefault(); next(); }
      else if (event.key === 'ArrowUp' && hasPrevious) { event.preventDefault(); previous(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, previous, hasNext, hasPrevious]);

  // A swipe up or down on the pick moves on phones.
  const touchRef = useRef(null);
  const onTouchStart = (event) => { touchRef.current = event.touches[0]?.clientY ?? null; };
  const onTouchEnd = (event) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (start == null) return;
    const delta = (event.changedTouches[0]?.clientY ?? start) - start;
    if (delta < -60 && hasNext) next();
    else if (delta > 60 && hasPrevious) previous();
  };

  const card = feed.current;
  // Loading, nothing left and offline are the title and one message, with no
  // chips or side panels (Figma "States / For You").
  const bare = feed.loading || feed.failed || (!card && feed.filter === 'all');
  if (bare) {
    return (
      <div className="fy-page fy-page--bare">
        <h1 className="fy-heading">{titleForView('for-you')}</h1>
        <div className="fy-stage">
          {feed.loading ? (
            <div className="fy-card fy-card--skeleton" role="status" aria-label={F.loading}><span /><span /><span /></div>
          ) : feed.failed ? (
            <Message icon="offline" title={F.error.title} body={F.error.body} action={F.error.retry} onAction={feed.reload} />
          ) : (
            <Message icon="bookmark" title={F.empty.title} body={F.empty.body} action={F.empty.action} onAction={onHome} primary />
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="fy-page">
      <Filters feed={feed} premium={premium} onControl={onControl} />

      <div className="fy-stage">
        {!card ? (
          <Message title={F.empty.filtered} action={F.empty.showAll} onAction={() => feed.setFilter('all')} />
        ) : (
          <div className="fy-pick" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <Pick feed={feed} kinds={kinds} meta={meta} overview={overview} showPersonal={showPersonal} onOpen={onOpen} art={art} />
            <div className="fy-beside">
              <Actions feed={feed} title={card.item.title} />
              <p className="fy-moves">
                <button type="button" onClick={next} disabled={!hasNext} aria-label={F.nextLabel}><span aria-hidden="true">↓</span> {F.next}</button>
                <button type="button" onClick={previous} disabled={!hasPrevious} aria-label={F.previousLabel}><span aria-hidden="true">↑</span> {F.previous}</button>
              </p>
            </div>
            {feed.swipeHint && hasNext && <p className="fy-swipe-hint">{F.swipeHint}</p>}
            {feed.comingUp[0] && (
              <button type="button" className="fy-peek" onClick={next} aria-label={F.nextLabel}>
                {art(feed.comingUp[0].item.poster_path, 'w342') && <img src={art(feed.comingUp[0].item.poster_path, 'w342')} alt="" />}
              </button>
            )}
          </div>
        )}
      </div>

      <aside className="fy-info">
        {card && (
          <section className="fy-panel" aria-labelledby="fy-why">
            <h2 id="fy-why" className="fy-panel-title">{F.why.title}</h2>
            <p className="fy-panel-body">{whyLine(card.reason)}</p>
            {!premium && isPersonalPick(card) && <LockedChip control="sources" onOpen={onControl} />}
          </section>
        )}
        <section className="fy-panel" aria-labelledby="fy-taste">
          <h2 id="fy-taste" className="fy-panel-title">{F.taste.title}</h2>
          {taste.tags.length === 0 ? (
            <p className="fy-panel-body">{F.taste.empty}</p>
          ) : (
            <>
              <ul className="fy-tags">{taste.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
              <p className="fy-panel-note">{F.taste.counts(taste.saved, taste.rated, taste.skipped)}</p>
            </>
          )}
        </section>
        {feed.comingUp.length > 0 && (
          <section className="fy-panel" aria-labelledby="fy-coming">
            <h2 id="fy-coming" className="fy-panel-title">{F.comingUp}</h2>
            <ul className="fy-coming">
              {feed.comingUp.map(upcoming => (
                <li key={upcoming.key}>
                  <span className="fy-coming-art">{art(upcoming.item.poster_path, 'w92') && <img src={art(upcoming.item.poster_path, 'w92')} alt="" loading="lazy" />}</span>
                  <span className="fy-coming-text">
                    <span className="fy-coming-title">{upcoming.item.title}</span>
                    <span className="fy-coming-kind">{kinds[upcoming.kind]}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
