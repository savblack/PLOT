// Stage B onboarding, step 1: "Pick 5 to get going" (Figma, Plot design
// system, "Stage B / Onboarding · Pick 5"). Render only, like
// OnboardingScreen.jsx: OnboardingFlow.jsx owns the data and the writes.
// Shown in place of the old poster grid.
//
// Where it departs from the mockup, on purpose: the mockup's covers are
// placeholders with the title set on them. Real posters carry their own
// title, so only the kind label is set on the artwork here.
import { useEffect, useRef, useState } from 'react';
import { posterUrl } from '../utils/images.js';
import PlotLogo from '../components/PlotLogo.jsx';
import Icon from '../components/Icon.jsx';
import ImportSourceIcon from '../components/ImportSourceIcon.jsx';
import ImportSourceDialog from '../components/ImportSourceDialog.jsx';
import { ImportPill } from '../components/ImportSourceLanes.jsx';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { availableImportSources } from '@plot/core/onboardingSetup.js';
import { importTileState } from '@plot/core/importJobs.js';
import { getConfig } from '@plot/core/config.js';
import { PICK_TABS, PICK_TARGET, pickKey, pickKind, pickStatus } from '@plot/core/onboardingPick5.js';
import { useSeedTileTimer } from '../hooks/useSeedTileTimer.js';
import { MEDIA } from '@plot/core/copy/media.js';
import './OnboardingPick5.css';

const F = ONBOARDING_FLOW;
const P = F.pick5;
const S = F.importSources;

// Two rows of four on desktop while a tab loads; one row while the next
// stretch of the list is on its way.
const SKELETON_COUNT = 8;
const MORE_SKELETON_COUNT = 4;
// Fetch the next stretch this far before the end of the grid comes into view.
const LOAD_MORE_MARGIN = '800px';

function Tile({ item, status, onPick, onRemove }) {
  const title = item.title || item.name || F.untitled;
  const kind = P.kinds[pickKind(item)];
  return (
    <li className={`p5-tile${status ? ' is-picked' : ''}`}>
      {/* The artwork is the quick way in: one tap wants it, another takes it back. */}
      <button
        type="button"
        className={`p5-cover${item.poster_path ? '' : ' p5-cover--bare'}`}
        onClick={() => (status ? onRemove(item) : onPick(item, 'want'))}
        aria-label={MEDIA.withShown(status ? P.removeLabel(title) : P.wantLabel(title), kind)}
      >
        {/* No poster (search can return one): the title stands in, as on the mockup's covers. */}
        {item.poster_path
          ? <img src={posterUrl(item.poster_path, 'w342')} alt="" loading="lazy" />
          : <span className="p5-cover-title">{title}</span>}
        <span className="p5-kind">{kind}</span>
        <span className="p5-badge"><Icon name={status ? 'check' : 'plus'} size={18} strokeWidth={2.25} /></span>
      </button>
      <p className="p5-caption">{P.caption(title, kind)}</p>
      <div className="p5-actions">
        <button type="button" className="p5-action" aria-pressed={status === 'want'} aria-label={P.wantLabel(title)} onClick={() => onPick(item, 'want')}>{P.want}</button>
        <button type="button" className="p5-action" aria-pressed={status === 'seen'} aria-label={P.seenLabel(title)} onClick={() => onPick(item, 'seen')}>{P.seen}</button>
      </div>
    </li>
  );
}

function SkeletonTile() {
  return (
    <li className="p5-tile p5-tile--skeleton" aria-hidden="true">
      <span className="p5-cover" />
      <span className="p5-skeleton-line" />
      <span className="p5-skeleton-pill" />
    </li>
  );
}

/**
 * @param {{
 *   saving: boolean, saveError: string | null, onSkip: () => void, onContinue: () => void,
 *   titles: ReturnType<typeof import('@plot/core/onboardingPick5.js').useOnboardingPickTitles>,
 *   onContinue: saves the picks and leaves for Home; there is no later step.
 *   picks: import('@plot/core/onboardingPick5.js').Pick[],
 *   progress: { count: number, remaining: number, ready: boolean },
 *   onPick: (item: any, status: 'want' | 'seen') => void, onRemove: (item: any) => void,
 *   importStart: ReturnType<typeof import('../hooks/useImportStart.js').useImportStart>,
 * }} props
 */
export default function OnboardingPick5({ saving, saveError, onSkip, onContinue, titles, picks, progress, onPick, onRemove, importStart }) {
  // Phones fold the import sources behind one row; desktop always lists them.
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const gridRef = useRef(null);
  useSeedTileTimer({ active: true, gridRef, itemCount: titles.items.length });

  // The grid scrolls on: when its end nears, ask for the next stretch. The
  // observer is rebuilt as titles arrive, so a screen tall enough to still
  // show the end asks again.
  const pageRef = useRef(null);
  const endRef = useRef(null);
  const { hasMore, loadMore } = titles;
  const shownCount = titles.items.length;
  useEffect(() => {
    const end = endRef.current;
    if (!hasMore || !end || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some(entry => entry.isIntersecting)) loadMore(); },
      { root: pageRef.current, rootMargin: LOAD_MORE_MARGIN },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, loadMore, shownCount]);

  const sources = availableImportSources(getConfig());
  const failed = titles.searchFailed || titles.loadFailed;
  const noResults = titles.hasQuery && !titles.searching && !titles.searchFailed && titles.items.length === 0;

  const cta = (
    <button type="button" className="p5-continue" disabled={!progress.ready || saving} onClick={onContinue}>
      {progress.ready ? P.continue : P.moreToGo(progress.remaining)}
    </button>
  );

  return (
    <div className="p5-page" ref={pageRef}>
      <div className="p5-topbar">
        <PlotLogo />
        <button type="button" className="p5-skip p5-only-wide" disabled={saving} onClick={onSkip}>{P.skip}</button>
      </div>

      <div className="p5-body">
        <main className="p5-main">
          <header className="p5-header">
            <div className="p5-heading">
              <h1 className="p5-title">{P.title}</h1>
              <p className="p5-sub"><span className="p5-only-wide">{P.subtitle}</span><span className="p5-only-narrow">{P.subtitleShort}</span></p>
            </div>
            <div className="p5-meter" role="img" aria-label={P.meterLabel(progress.count, PICK_TARGET)}>
              <p className="p5-meter-count"><strong>{progress.count}</strong> {P.ofTarget(PICK_TARGET)}</p>
              <div className="p5-meter-bar">
                {Array.from({ length: PICK_TARGET }, (_, i) => <span key={i} className={i < progress.count ? 'is-on' : ''} />)}
              </div>
            </div>
          </header>

          <ImportPill pill={importStart.pill} />

          <button type="button" className="p5-import-row p5-only-narrow" aria-expanded={sourcesOpen} onClick={() => setSourcesOpen(open => !open)}>
            <Icon name="upload" size={20} />
            <span className="p5-import-row-text"><strong>{P.express.rowTitle}</strong><span>{P.express.rowBody}</span></span>
            <svg className={`p5-chevron${sourcesOpen ? ' is-open' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>

          <div className="p5-controls">
            <div className="p5-tabs" role="radiogroup" aria-label={P.tabsLabel}>
              {PICK_TABS.map(id => (
                <button key={id} type="button" role="radio" aria-checked={titles.tab === id} className="p5-tab" onClick={() => titles.setTab(id)}>{P.tabs[id]}</button>
              ))}
            </div>
            <label className="p5-search">
              <Icon name="search" size={18} />
              <input
                type="search"
                className="onboarding-input"
                aria-label={P.searchPlaceholder}
                placeholder={P.searchPlaceholder}
                value={titles.query}
                onChange={e => titles.setQuery(e.target.value)}
              />
            </label>
          </div>

          {/* A failed load says so and offers Retry. */}
          {failed && (
            <div className="ob-load-error p5-load-error" role="status">
              <span>{titles.searchFailed ? F.seed.searchError : P.loadError}</span>
              <button type="button" onClick={titles.searchFailed ? titles.retrySearch : titles.retryLoad}>{F.seed.retry}</button>
            </div>
          )}
          {/* A search that worked and matched nothing. */}
          {noResults && <p className="ob-empty" role="status">{F.seed.noResults}</p>}

          <ul className="p5-grid" ref={gridRef}>
            {titles.loading || (titles.hasQuery && titles.searching && titles.items.length === 0)
              ? Array.from({ length: SKELETON_COUNT }, (_, i) => <SkeletonTile key={i} />)
              : titles.items.map(item => (
                <Tile key={pickKey(item)} item={item} status={pickStatus(picks, item)} onPick={onPick} onRemove={onRemove} />
              ))}
            {titles.loadingMore && Array.from({ length: MORE_SKELETON_COUNT }, (_, i) => <SkeletonTile key={`more-${i}`} />)}
          </ul>
          <div ref={endRef} aria-hidden="true" />
        </main>

        <aside className={`p5-side${sourcesOpen ? ' is-open' : ''}`}>
          <section className="p5-express" aria-labelledby="p5-express-title">
            <p className="p5-eyebrow">{P.express.eyebrow}</p>
            <h2 className="p5-express-title" id="p5-express-title">{P.express.title}</h2>
            <p className="p5-express-body">{P.express.body}</p>
            <ul className="p5-sources" aria-label={S.sourcesLabel}>
              {sources.map(src => {
                const held = importTileState(importStart.jobs, importStart.current, src.id);
                const line = held === 'importing' ? S.tileImporting : held === 'queued' ? S.tileQueued
                  : src.lane === 'upload' ? P.express.upload : P.express.connect;
                return (
                  <li key={src.id}>
                    <button type="button" className="p5-source" disabled={!!held} onClick={() => importStart.pick(src.id)}>
                      <ImportSourceIcon id={src.id} name={src.name} size={36} />
                      <span className="p5-source-text"><strong>{src.name}</strong><span>{line}</span></span>
                      <Icon name={src.lane === 'upload' ? 'upload' : 'arrowRight'} size={18} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="p5-express-note">{P.express.counts}</p>
          </section>

          <div className="p5-continue-box p5-only-wide">
            {saveError && <p className="ob-error" role="alert">{saveError}</p>}
            {cta}
            <p className="p5-hint">{P.hint}</p>
          </div>
        </aside>
      </div>

      {/* Phones: Skip and Continue ride a bar at the foot of the screen. */}
      <div className="p5-bar p5-only-narrow">
        {saveError && <p className="ob-error" role="alert">{saveError}</p>}
        <div className="p5-bar-row">
          <button type="button" className="p5-skip" disabled={saving} onClick={onSkip}>{P.skip}</button>
          {cta}
        </div>
      </div>

      <ImportSourceDialog start={importStart} onContinue={importStart.close} onAddAnother={importStart.addAnother} quiet />
    </div>
  );
}
