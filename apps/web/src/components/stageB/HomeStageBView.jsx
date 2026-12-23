// Stage B Home (Figma, Plot design system, "Stage B / Home"): new user with
// five saved, new user who skipped, and returning. Render only: HomeStageB.jsx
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
import { HOME_SETUP_TITLE_TARGET } from '@plot/core/homeStageB.js';
import StateStageB, { StateStageBSkeleton } from './StateStageB.jsx';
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

function SetupStep({ step, setup }) {
  const S = H.setup.steps[step.id];
  const title = step.id === 'titles' ? S.title(HOME_SETUP_TITLE_TARGET) : S.title;
  let sub;
  if (step.id === 'titles') sub = (step.done ? S.subDone : setup.shelfBelow ? S.subOpen : S.subOpenSearch)(setup.titlesCount, HOME_SETUP_TITLE_TARGET);
  else if (step.id === 'services') sub = step.done ? S.subDone(setup.servicesCount) : S.sub;
  else sub = setup.alertsFailed ? S.error : step.done ? S.subDone : S.sub;
  const dot = (
    <span className="hb-step-dot" aria-hidden="true">
      {step.done ? <Icon name="check" size={16} strokeWidth={2.25} /> : step.number}
    </span>
  );
  const text = (
    <span className="hb-step-text">
      <span className="hb-step-title">{title}</span>
      <span className="hb-step-sub" role={step.id === 'alerts' && setup.alertsFailed ? 'alert' : undefined}>{sub}</span>
    </span>
  );
  const className = `hb-step${step.done ? ' is-done' : ''}${step.current ? ' is-current' : ''}`;
  // A finished step has nothing to open.
  if (step.done) {
    return (
      <li className={className}>
        {dot}{text}
        {step.done && <span className="hb-sr">{H.setup.done}</span>}
      </li>
    );
  }
  return (
    <li className="hb-step-item">
      <button type="button" className={className} onClick={() => setup.onStep(step.id)} disabled={step.id === 'alerts' && setup.alertsBusy}>
        {dot}{text}
        {step.current && <Icon name="arrowRight" size={20} className="hb-step-arrow" />}
      </button>
    </li>
  );
}

function QuickAdd({ quickAdd, kinds }) {
  const open = quickAdd.active;
  return (
    <div className="hb-quick">
      {/* Add takes the first match; with nothing typed yet it puts the cursor in the field. */}
      <form className="hb-quick-field" role="search" onSubmit={e => { e.preventDefault(); const first = quickAdd.items.find(item => !quickAdd.isSaved(item)); if (first) quickAdd.onAdd(first); else e.currentTarget.querySelector('input')?.focus(); }}>
        <Icon name="search" size={20} />
        <input
          id="hb-quick-add"
          type="search"
          value={quickAdd.query}
          onChange={e => quickAdd.onQuery(e.target.value)}
          placeholder={H.setup.searchPlaceholder}
          aria-label={H.setup.searchLabel}
          autoComplete="off"
        />
        <button type="submit" className="hb-btn hb-btn--accent">
          <Icon name="plus" size={16} strokeWidth={2.25} />
          <span>{H.setup.add}</span>
        </button>
      </form>
      {open && (
        <ul className="hb-quick-results" aria-busy={quickAdd.searching}>
          {quickAdd.failed && <li className="hb-quick-note" role="alert">{H.setup.searchError}</li>}
          {!quickAdd.failed && !quickAdd.searching && !quickAdd.items.length && <li className="hb-quick-note">{H.setup.noResults}</li>}
          {quickAdd.items.slice(0, 6).map(item => {
            const title = item.title || item.name || '';
            const saved = quickAdd.isSaved(item);
            const year = (item.release_date || item.first_air_date || '').slice(0, 4);
            return (
              <li key={`${item.media_type}-${item.id}`} className="hb-quick-row">
                <span className="hb-quick-thumb">{item.poster_path && <img src={posterUrl(item.poster_path, 'w92')} alt="" loading="lazy" />}</span>
                <span className="hb-quick-text">
                  <span className="hb-quick-title">{title}</span>
                  <span className="hb-quick-meta">{[kinds[quickAdd.kindOf(item)], year].filter(Boolean).join(' · ')}</span>
                </span>
                <button type="button" className={`hb-btn hb-btn--small${saved ? ' is-saved' : ' hb-btn--accent'}`} disabled={saved || quickAdd.busyKey === `${item.media_type}-${item.id}`} onClick={() => quickAdd.onAdd(item)} aria-label={saved ? undefined : H.setup.addTitle(title)}>
                  <Icon name={saved ? 'check' : 'plus'} size={14} strokeWidth={2.25} />
                  <span>{saved ? H.setup.added : H.setup.add}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SetupCard({ setup, kinds }) {
  return (
    <section className="hb-setup" aria-labelledby="hb-setup-title">
      <div className="hb-setup-head">
        <div className="hb-setup-titles">
          <h2 id="hb-setup-title" className="hb-shelf-title">{H.setup.title}</h2>
          <p className="hb-setup-body">{H.setup.body}</p>
        </div>
        <div className="hb-setup-progress">
          <span className="hb-setup-count hb-setup-count--long">{H.setup.progress(setup.doneCount, setup.total)}</span>
          <span className="hb-setup-count hb-setup-count--short" aria-hidden="true">{H.setup.progressShort(setup.doneCount, setup.total)}</span>
          <button type="button" className="hb-icon-btn hb-setup-dismiss" onClick={setup.onDismiss} aria-label={H.setup.dismiss}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>
      <ol className="hb-steps">
        {setup.steps.map(step => <SetupStep key={step.id} step={step} setup={setup} />)}
      </ol>
      {/* The search and the import line are on the desktop card only; the
          phone card is the three steps, and its first step opens Search. */}
      {setup.quickAdd && <QuickAdd quickAdd={setup.quickAdd} kinds={kinds} />}
      {setup.onImport && (
        <p className="hb-setup-import">
          {H.setup.importLead}{' '}
          <button type="button" className="hb-link" onClick={setup.onImport}>{H.setup.importLink}</button>
        </p>
      )}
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

export function PosterCard({ item, kind, meta, saved, onOpen, onToggleSave }) {
  const title = item.title || item.name || '';
  return (
    <li className="hb-card">
      <div className="hb-card-art">
        <button type="button" className="hb-card-open" onClick={() => onOpen(item)} aria-label={H.forYou.open(title)}>
          <Cover path={item.poster_path ?? item.posterPath} src={item.coverUrl} title={title} kind={kind} />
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
            <button type="button" className="hb-btn hb-btn--accent" onClick={forYou.onWant} disabled={forYou.saved || forYou.busy}>
              {forYou.saved && <Icon name="check" size={16} />}
              <span>{forYou.saved ? H.forYou.saved : (forYou.wantLabel ?? H.forYou.want)}</span>
            </button>
          )}
          {/* The free plan keeps something else: a calm lock that opens the Premium sheet. */}
          {forYou.onLocked && (
            <button type="button" className="hb-btn hb-btn--glass" onClick={forYou.onLocked} aria-label={FOR_YOU.locked.label(item.title)}>
              <Icon name="spark" size={16} />
              <span>{FOR_YOU.locked.action}</span>
            </button>
          )}
          {forYou.hasNext && (
            <button type="button" className="hb-btn hb-btn--glass" onClick={forYou.onNext}>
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
 *   mode: 'skipped' | 'new' | 'returning',
 *   head: { eyebrow: string, title: string, sub: string },
 *   kinds: Record<'movie' | 'tv' | 'anime', string>,
 *   setup: object | null,
 *   upNext: { rows: any[], sub: string, onSeeAll?: () => void, onOpen: (row: any) => void, onMark: ((row: any) => void) | null, busyKey: string | null, failed: boolean },
 *   forYou: object | null,
 *   releases: { cards: any[], sub: string, onSeeAll: () => void, onOpen: (card: any) => void } | null,
 *   rails: Array<{ id: string, title: string, sub: string, items: any[], seeAll?: string, onSeeAll?: () => void }>,
 *   cards: { kindOf: (item: any) => 'movie' | 'tv' | 'anime', isSaved: (item: any) => boolean, onOpen: (item: any) => void, onToggleSave: ((item: any) => void) | null },
 *   state?: null | { kind: 'loading' } | { kind: 'empty', onAction: () => void } | { kind: 'error', onRetry: () => void },
 * }} props  `state`: Home before it has loaded, with nothing to show, or after
 *   a load failed (Figma "States / Home"). Then only `head.title` is read.
 */
export default function HomeStageBView({ mode, head, kinds, setup, upNext, forYou, releases, rails, cards, state = null, notice = null, shelves = null, look = null }) {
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
    <div className={`hb-page hb-page--${mode}`} data-density={look?.density ?? 'comfy'} data-card-style={look?.cardStyle ?? 'poster'}>
      <header className="hb-greeting">
        <p className="hb-eyebrow">{head.eyebrow}</p>
        <h1 className="hb-headline">{head.title}</h1>
        <p className="hb-lede">{head.sub}</p>
      </header>

      {/* A slot for a note above the page (the free-trial note). */}
      {notice}

      {setup && <SetupCard setup={setup} kinds={kinds} />}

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

      {/* Returning accounts: the discovery shelves, calendar and charts (HomeShelvesStageB). */}
      {shelves}

      {rails.filter(rail => rail.items.length > 0).map(rail => (
        <section key={rail.id} className="hb-shelf" aria-labelledby={`hb-rail-${rail.id}`}>
          <ShelfHeader id={`hb-rail-${rail.id}`} title={rail.title} sub={rail.sub} seeAll={rail.seeAll} onSeeAll={rail.onSeeAll} />
          <ul className="hb-rail">
            {rail.items.map(item => (
              <PosterCard key={`${item.media_type}-${item.id}`} item={item} kind={kinds[cards.kindOf(item)]} meta={kinds[cards.kindOf(item)]} saved={cards.isSaved(item)} onOpen={cards.onOpen} onToggleSave={cards.onToggleSave} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
