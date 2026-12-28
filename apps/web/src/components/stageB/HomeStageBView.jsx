// Stage B Home (Figma, Plot design system, "Stage B / Home"). Every account
// gets the same page; a new one has the setup card on top (Savannah, 28 Dec
// 2026). Render only: HomeStageB.jsx
// owns the data and the writes, so Storybook can draw every state from
// fixtures. Shown in place of DiscoverView.
//
// Where it departs from the mockup, on purpose: the mockup's covers are
// placeholders with the title set on them. Real posters carry their own
// title, so only the kind label is set on the artwork here.
//
// Mobile: apps/mobile/components/stageB/HomeStageB.tsx (same rules and copy
// from @plot/core/homeStageB.js).
import { posterUrl, backdropUrl } from '../../utils/images.js';
import Icon from '../Icon.jsx';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import StateStageB, { StateStageBSkeleton } from './StateStageB.jsx';
import { MEDIA } from '@plot/core/copy/media.js';
import './HomeStageB.css';

const H = HOME_STAGE_B;

/**
 * A poster. `path` is a TMDB poster path; `src` is a whole address, for a
 * book, game or anime cover, drawn in the same upright frame.
 */
export function Cover({ path, src = null, title, kind, size = 'w342' }) {
  const url = src || (path ? posterUrl(path, size) : null);
  return (
    <span className={`hb-cover${url ? '' : ' hb-cover--bare'}`}>
      {url
        ? <img src={url} alt="" loading="lazy" />
        : <span className="hb-cover-title">{title}</span>}
      {kind && <span className="hb-kind">{kind}</span>}
    </span>
  );
}

export function ShelfHeader({ id, title, sub, seeAll, onSeeAll }) {
  return (
    <div className="hb-shelf-head">
      <div className="hb-shelf-titles">
        <h2 id={id} className="hb-shelf-title">{title}</h2>
        {sub && <p className="hb-shelf-sub">{sub}</p>}
      </div>
      {seeAll && (
        <button type="button" className="hb-see-all" onClick={onSeeAll}>
          <span>{seeAll}</span>
          <Icon name="chevronRight" size={16} />
        </button>
      )}
    </div>
  );
}

// One step at a time, with one button (Savannah, 28 Dec 2026; the same card
// as the iPhone app's). The next step takes its place when this one is done.
function SetupNext({ setup }) {
  const step = setup.steps.find(s => s.current);
  if (!step) return null;
  const S = H.setup.steps[step.id];
  const failed = step.id === 'alerts' && setup.alertsFailed;
  const sub = step.id === 'titles' ? S.subOpenSearch : failed ? S.error : S.sub;
  return (
    <section className="hb-setup" aria-labelledby="hb-setup-title">
      <div className="hb-setup-head">
        <p className="hb-eyebrow hb-eyebrow--accent">{H.setup.stepOf(step.number, setup.total)}</p>
        <button type="button" className="hb-icon-btn" onClick={setup.onDismiss} aria-label={H.setup.dismiss}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="hb-setup-titles">
        <h2 id="hb-setup-title" className="hb-shelf-title">{S.title}</h2>
        <p className="hb-setup-body" role={failed ? 'alert' : undefined}>{sub}</p>
      </div>
      <div className="hb-setup-action">
        <button type="button" className="btn btn-primary" onClick={() => setup.onStep(step.id)} disabled={step.id === 'alerts' && setup.alertsBusy}>
          {S.action}
        </button>
      </div>
    </section>
  );
}

function UpNextCard({ row, upNext }) {
  // A book, game or anime opens its own page, where progress is changed. A
  // row the free plan keeps read-only has no check either.
  const canMark = upNext.onMark && row.source !== 'media' && !row.readOnly;
  const label = row.mediaType === 'tv' && row.season && row.episode
    ? H.upNext.markEpisode(row.title, row.season, row.episode)
    : H.upNext.markWatched(row.title);
  return (
    <li className="hb-next">
      <button type="button" className="hb-next-open" onClick={() => upNext.onOpen(row)}>
        <Cover path={row.posterPath} src={row.coverUrl} title="" size="w154" />
        <span className="hb-next-body">
          <span className="hb-eyebrow hb-eyebrow--accent">{row.eyebrow}</span>
          <span className="hb-next-title">{row.title}</span>
          <span className="hb-next-meta">{row.meta}</span>
          {row.progress != null && <span className="hb-bar" aria-hidden="true"><span style={{ width: `${Math.round(Math.max(0, Math.min(1, row.progress)) * 100)}%` }} /></span>}
        </span>
      </button>
      {canMark && (
        <button type="button" className="hb-check" onClick={() => upNext.onMark(row)} disabled={upNext.busyKey === row.key} aria-label={label}>
          <Icon name="check" size={18} strokeWidth={2.25} />
        </button>
      )}
    </li>
  );
}

// No media label on the poster: the line under the title already names it.
export function PosterCard({ item, kind, meta, saved, onOpen, onToggleSave }) {
  const title = item.title || item.name || '';
  return (
    <li className="hb-card">
      <div className="hb-card-art">
        <button type="button" className="hb-card-open" onClick={() => onOpen(item)} aria-label={MEDIA.withShown(H.forYou.open(title), kind)}>
          <Cover path={item.poster_path ?? item.posterPath} src={item.coverUrl} title={title} />
        </button>
        {onToggleSave && (
          <button type="button" className={`hb-badge${saved ? ' is-saved' : ''}`} onClick={() => onToggleSave(item)} aria-pressed={saved} aria-label={saved ? H.unsave(title) : H.save(title)}>
            <Icon name={saved ? 'check' : 'plus'} size={18} strokeWidth={2.25} />
          </button>
        )}
      </div>
      <p className="hb-card-title">{title}</p>
      <p className="hb-card-meta">{meta}</p>
    </li>
  );
}

function ForYouCard({ forYou, kinds }) {
  const { item, reason, detail } = forYou.pick;
  const backdrop = item.backdrop_path ? backdropUrl(item.backdrop_path, 'w1280') : null;
  return (
    <section className="hb-foryou" aria-labelledby="hb-foryou-title">
      {backdrop && <img className="hb-foryou-backdrop" src={backdrop} alt="" />}
      <div className="hb-foryou-scrim" aria-hidden="true" />
      <div className="hb-foryou-copy">
        <p className="hb-eyebrow hb-foryou-eyebrow"><Icon name="forYou" size={16} /><span>{H.forYou.eyebrow}</span></p>
        <h2 id="hb-foryou-title" className="hb-foryou-title">
          <button type="button" onClick={() => forYou.onOpen(item)}>{item.title}</button>
        </h2>
        <p className="hb-foryou-reason">{[reason, detail].filter(Boolean).join(' ')}</p>
        <div className="hb-foryou-actions">
          {forYou.onWant && (
            <button type="button" className="btn btn-primary" onClick={forYou.onWant} disabled={forYou.saved || forYou.busy}>
              {forYou.saved && <Icon name="check" size={16} />}
              <span>{forYou.saved ? H.forYou.saved : (forYou.wantLabel ?? H.forYou.want)}</span>
            </button>
          )}
          {/* The free plan keeps something else: a calm lock that opens the Premium sheet. */}
          {forYou.onLocked && (
            <button type="button" className="btn btn-secondary btn-on-image" onClick={forYou.onLocked} aria-label={FOR_YOU.locked.label(item.title)}>
              <Icon name="spark" size={16} />
              <span>{FOR_YOU.locked.action}</span>
            </button>
          )}
          {forYou.hasNext && (
            <button type="button" className="btn btn-secondary btn-on-image" onClick={forYou.onNext}>
              <span className="hb-foryou-next--wide">{H.forYou.next}</span>
              <span className="hb-foryou-next--narrow">{H.forYou.nextMobile}</span>
            </button>
          )}
          {forYou.hasNext && <span className="hb-foryou-hint">{H.forYou.keyHint}</span>}
        </div>
      </div>
      <div className="hb-foryou-stack" aria-hidden="true">
        {forYou.hasNext && <span className="hb-foryou-peek hb-foryou-peek--far" />}
        {forYou.hasNext && <span className="hb-foryou-peek" />}
        <Cover path={item.poster_path} src={item.coverUrl} title={item.title} kind={forYou.kindLabel ?? kinds[forYou.kindOf(item)]} />
      </div>
    </section>
  );
}

/**
 * @param {{
 *   head: { title: string },
 *   kinds: Record<'movie' | 'tv' | 'anime', string>,
 *   setup: object | null,
 *   upNext: { rows: any[], sub: string, onSeeAll?: () => void, onOpen: (row: any) => void, onMark: ((row: any) => void) | null, busyKey: string | null, failed: boolean },
 *   forYou: object | null,
 *   releases: { cards: any[], sub: string, onSeeAll: () => void, onOpen: (card: any) => void } | null,
 *   state?: null | { kind: 'loading' } | { kind: 'empty', onAction: () => void } | { kind: 'error', onRetry: () => void },
 * }} props  `state`: Home before it has loaded, with nothing to show, or after
 *   a load failed (Figma "States / Home").
 */
export default function HomeStageBView({ head, kinds, setup, upNext, forYou, releases, state = null, notice = null, shelves = null, look = null }) {
  if (state) {
    return (
      <div className="hb-page hb-page--state">
        <header className="hb-greeting">
          <h1 className="hb-headline">{head.title}</h1>
        </header>
        {state.kind === 'loading' ? (
          <StateStageBSkeleton kind="shelves" label={H.states.loading} />
        ) : state.kind === 'error' ? (
          <StateStageB kind="error" fill onAction={state.onRetry} />
        ) : (
          <StateStageB fill title={H.states.empty.title} body={H.states.empty.body} action={H.states.empty.action} onAction={state.onAction} />
        )}
      </div>
    );
  }
  return (
    <div className="hb-page hb-page--returning" data-density={look?.density ?? 'comfy'} data-card-style={look?.cardStyle ?? 'poster'}>
      <header className="hb-greeting">
        <h1 className="hb-headline">{head.title}</h1>
      </header>

      {/* A slot for a note above the page (the free-trial note). */}
      {notice}

      {setup && <SetupNext setup={setup} />}

      {upNext.rows.length > 0 && (
        <section className="hb-shelf hb-upnext" aria-labelledby="hb-upnext-title">
          <ShelfHeader id="hb-upnext-title" title={H.upNext.title} sub={upNext.sub} seeAll={upNext.onSeeAll ? upNext.seeAll : null} onSeeAll={upNext.onSeeAll} />
          <ul className="hb-next-list">
            {upNext.rows.map(row => <UpNextCard key={row.key} row={row} upNext={upNext} />)}
          </ul>
          {upNext.failed && <p className="hb-error" role="alert">{H.upNext.markError}</p>}
        </section>
      )}

      {forYou && <ForYouCard forYou={forYou} kinds={kinds} />}

      {releases && releases.cards.length > 0 && (
        <section className="hb-shelf" aria-labelledby="hb-out-title">
          <ShelfHeader id="hb-out-title" title={H.outThisWeek.title} sub={releases.sub} seeAll={releases.seeAll} onSeeAll={releases.onSeeAll} />
          <ul className="hb-rail">
            {releases.cards.map(card => (
              <PosterCard key={card.key} item={{ id: card.tmdbId, media_type: card.mediaType, title: card.title, poster_path: card.posterPath, coverUrl: card.coverUrl }} kind={card.kindLabel ?? kinds[card.kind]} meta={card.meta} onOpen={() => releases.onOpen(card)} />
            ))}
          </ul>
        </section>
      )}

      {/* The discovery shelves, calendar and charts (HomeShelvesStageB). */}
      {shelves}
    </div>
  );
}
