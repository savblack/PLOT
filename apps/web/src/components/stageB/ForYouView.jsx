// For You (Figma "Web / For You" 1 to 6 and "Mobile / For You"; issue #1872):
// one pick at a time, with the reason it was picked. Render only:
// ForYouStageB.jsx owns the data, so Storybook can draw every state. Shown at
// /for-you.
//
// Desktop: media chips on the left, the pick in the middle with its actions
// beside it, and "Why this pick", "Your taste so far" and "Coming up" on the
// right. Phones: the chips run across the top of the pick and the actions sit
// on it.
//
// Mobile: apps/mobile/app/(app)/for-you.tsx (same rules from @plot/core/forYou.js).
import { useEffect, useRef } from 'react';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { FOR_YOU_FILTERS } from '@plot/core/forYou.js';
import { titleForView } from '@plot/core/navigation.js';
import { posterUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import ReadOnlyLine from '../ReadOnlyLine.jsx';
import './ForYou.css';

const F = FOR_YOU;
const STARS = [1, 2, 3, 4, 5];

// One sentence per reason; the book, game and anime ones come from catalogPicks.js.
function sentence(copy, reason) {
  if (reason.type === 'watched') return copy.watched(reason.title, reason.stars);
  if (reason.type === 'saved') return copy.saved(reason.titles);
  if (reason.type === 'similar') return copy.similar(reason.seedKind, reason.title);
  if (reason.type === 'author') return copy.author(reason.name);
  if (reason.type === 'adapted') return copy.adapted(reason.title);
  if (reason.type === 'popular') return copy.popular(reason.kind);
  return copy.trending(reason.kind);
}
const reasonLine = (reason) => sentence(F.reason, reason);
const whyLine = (reason) => sentence(F.why, reason);
// A book, game or anime is named by what it is ("Book", "Manga"), a movie or show by its chip.
const kindLabel = (card, kinds) => (card.catalog ? kinds[card.item.kind] : kinds[card.kind]);
// A catalog cover is a whole address; a TMDB poster is a path.
const artFor = (item, art, size) => item.coverUrl || art(item.poster_path, size);

function Filters({ feed }) {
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
  const { state, current } = feed;
  const kind = current?.catalog ? current.item.kind : null;
  return (
    <button type="button" className={`fy-btn ${state.saved ? 'fy-btn--plain' : 'fy-btn--accent'}`} onClick={state.saved ? feed.undoWant : feed.want} disabled={feed.busy} aria-pressed={!!state.saved} aria-label={state.saved ? undefined : (kind ? F.wantForLabel(kind, title) : F.wantLabel(title))}>
      <Icon name={state.saved ? 'check' : 'bookmark'} size={18} />
      <span>{state.saved ? F.saved : (kind ? F.wantFor(kind) : F.want)}</span>
    </button>
  );
}

// In place of the saves when the free plan keeps something else: a calm
// Premium button that opens the Premium sheet (reason allMedia).
function LockButton({ title, onLocked, className = '' }) {
  return (
    <button type="button" className={`fy-btn fy-btn--plain fy-btn--lock${className}`} onClick={onLocked} aria-label={F.locked.label(title)}>
      <Icon name="spark" size={18} />
      <span>{F.locked.action}</span>
    </button>
  );
}

function SeenLabel({ feed }) {
  const kind = feed.current?.catalog ? feed.current.item.kind : null;
  return <span>{kind ? F.doneFor(kind) : F.seen}</span>;
}

// Beside the pick on desktop. `canSave` false (movies and TV read-only on the
// free plan) leaves out the two that save; "Not for me" is kept on this device
// and saves nothing to the account.
function Actions({ feed, title, canSave, onLocked }) {
  const { state } = feed;
  if (state.hidden) return <div className="fy-actions" />;
  const locked = feed.locked && onLocked;
  return (
    <div className="fy-actions">
      {locked && <LockButton title={title} onLocked={onLocked} />}
      {canSave && !feed.locked && <WantButton feed={feed} title={title} />}
      {canSave && !feed.locked && (
        <button type="button" className="fy-btn fy-btn--plain" onClick={feed.seen} disabled={feed.busy || !!state.seen} aria-label={feed.current?.catalog ? F.doneForLabel(feed.current.item.kind, title) : F.seenLabel(title)}>
          <Icon name="check" size={18} />
          <SeenLabel feed={feed} />
        </button>
      )}
      <button type="button" className="fy-btn fy-btn--quiet" onClick={feed.notForMe} aria-label={F.notForMeLabel(title)}>
        <Icon name="close" size={18} />
        <span>{F.notForMe}</span>
      </button>
    </div>
  );
}

// On the pick itself on phones, where there is no room beside it.
function RoundActions({ feed, title, canSave }) {
  return (
    <div className="fy-round">
      {canSave && !feed.locked && (
        <button type="button" onClick={feed.seen} disabled={feed.busy} aria-label={feed.current?.catalog ? F.doneForLabel(feed.current.item.kind, title) : F.seenLabel(title)}>
          <span className="fy-round-icon"><Icon name="check" size={20} /></span>
          <SeenLabel feed={feed} />
        </button>
      )}
      <button type="button" onClick={feed.notForMe} aria-label={F.notForMeLabel(title)}>
        <span className="fy-round-icon"><Icon name="close" size={20} /></span>
        <span>{F.notForMe}</span>
      </button>
    </div>
  );
}

function Pick({ feed, kinds, meta, overview, showPersonal, onOpen, art, readOnlyNote, onLocked }) {
  const canSave = !readOnlyNote;
  const { current: card, state } = feed;
  const title = card.item.title;
  const poster = artFor(card.item, art, 'w780');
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
        <p className="fy-kind">{kindLabel(card, kinds)}</p>
        <h2 id="fy-card-title" className="fy-title">
          <button type="button" onClick={() => onOpen(card.item)} aria-label={F.open(title)}>{title}</button>
        </h2>
        {!quiet && meta.length > 0 && <p className="fy-meta">{meta.join(' · ')}</p>}
        {!quiet && overview && <p className="fy-overview">{overview}</p>}
        {!quiet && <p className="fy-reason"><Icon name="forYou" size={14} /><span>{reasonLine(card.reason)}</span></p>}
        {state.seen && !state.hidden && <RateBox feed={feed} title={title} />}
        {state.hidden && <HiddenBox feed={feed} />}
        {feed.saveFailed && <p className="fy-error" role="alert">{F.saveError}</p>}
        {!quiet && canSave && !feed.locked && <div className="fy-card-actions"><WantButton feed={feed} title={title} /></div>}
        {!quiet && feed.locked && onLocked && <div className="fy-card-actions"><LockButton title={title} onLocked={onLocked} /></div>}
        {/* On the pick on phones; beside it on desktop. */}
        {readOnlyNote && <ReadOnlyLine className="read-only-line fy-readonly" text={readOnlyNote} />}
        {!readOnlyNote && feed.locked && feed.lockedGroup && <ReadOnlyLine className="read-only-line fy-readonly" text={F.locked.line(feed.lockedGroup)} />}
      </div>
      {!quiet && <RoundActions feed={feed} title={title} canSave={canSave} />}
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
 *   showPersonal: boolean,
 *   onOpen: (item: any) => void,
 *   onHome: () => void,
 *   readOnlyNote?: string | null,
 *   onLocked?: (() => void) | null,
 *   art?: (path: string | null | undefined, size: string) => string | null,
 * }} props  `onLocked` opens the Premium sheet from a pick the free plan does
 *   not keep (`feed.locked`); without it a locked pick shows no saves at all.  `art` turns a poster path into an address; stories pass one that draws nothing.
 *   `readOnlyNote`: movies and TV are read-only on this person's free plan
 *   (FREE_PLAN.readOnly.screen). The buttons that save are left out and the
 *   note is shown once, with its link to the plans.
 */
export default function ForYouView({ feed, kinds, meta, overview, taste, showPersonal, onOpen, onHome, readOnlyNote = null, onLocked = null, art = posterUrl }) {
  const canSave = !readOnlyNote;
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
      <Filters feed={feed} />

      <div className="fy-stage">
        {!card ? (
          <Message title={F.empty.filtered} action={F.empty.showAll} onAction={() => feed.setFilter('all')} />
        ) : (
          <div className="fy-pick" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <Pick feed={feed} kinds={kinds} meta={meta} overview={overview} showPersonal={showPersonal} onOpen={onOpen} art={art} readOnlyNote={readOnlyNote} onLocked={onLocked} />
            <div className="fy-beside">
              <Actions feed={feed} title={card.item.title} canSave={canSave} onLocked={onLocked} />
              {readOnlyNote && <ReadOnlyLine className="read-only-line" text={readOnlyNote} />}
              {!readOnlyNote && feed.locked && feed.lockedGroup && <ReadOnlyLine className="read-only-line" text={F.locked.line(feed.lockedGroup)} />}
              <p className="fy-moves">
                <button type="button" onClick={next} disabled={!hasNext} aria-label={F.nextLabel}><span aria-hidden="true">↓</span> {F.next}</button>
                <button type="button" onClick={previous} disabled={!hasPrevious} aria-label={F.previousLabel}><span aria-hidden="true">↑</span> {F.previous}</button>
              </p>
            </div>
            {feed.swipeHint && hasNext && <p className="fy-swipe-hint">{F.swipeHint}</p>}
            {feed.comingUp[0] && (
              <button type="button" className="fy-peek" onClick={next} aria-label={F.nextLabel}>
                {artFor(feed.comingUp[0].item, art, 'w342') && <img src={artFor(feed.comingUp[0].item, art, 'w342')} alt="" />}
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
                  <span className="fy-coming-art">{artFor(upcoming.item, art, 'w92') && <img src={artFor(upcoming.item, art, 'w92')} alt="" loading="lazy" />}</span>
                  <span className="fy-coming-text">
                    <span className="fy-coming-title">{upcoming.item.title}</span>
                    <span className="fy-coming-kind">{kindLabel(upcoming, kinds)}</span>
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
