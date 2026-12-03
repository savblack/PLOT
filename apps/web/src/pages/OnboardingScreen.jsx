// The onboarding screens, render only. OnboardingFlow.jsx owns the data and
// the writes and passes everything in, so Storybook can show every step
// without an account.
import { useEffect, useRef } from 'react';
import { posterUrl, logoUrl } from '../utils/images.js';
import PlotLogo from '../components/PlotLogo.jsx';
import ImportSourceIcon from '../components/ImportSourceIcon.jsx';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { IMPORT_JOBS } from '../copy/importJobs.js';
import { COMMON } from '../copy/common.js';
import { REGIONS } from '@plot/core/regions.js';
import { ONBOARDING_PROGRESS, ONBOARDING_PROGRESS_TOTAL, findImportSource } from '@plot/core/onboardingSetup.js';
import { importSourceName } from '@plot/core/importJobs.js';
import { TILE_LOAD_TIMEOUT_MS, tileLoadPayload } from '@plot/core/onboardingTileTimer.js';
import { EVENTS, track } from '../lib/analytics.js';
import ImportSourceLanes, { ImportPill } from '../components/ImportSourceLanes.jsx';
import ImportSourceDialog from '../components/ImportSourceDialog.jsx';
import Icon from '../components/Icon.jsx';
import './OnboardingFlow.css';

const F = ONBOARDING_FLOW;

function Chevron({ left = false, className = 'ob-chevron' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={left ? 'M15 18l-6-6 6-6' : 'M9 6l6 6-6 6'} />
    </svg>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
  );
}

/* The picked source's panel: a file drop for an export, or connect + import
   for an account. Once the job is queued, setup carries on. */
function Progress({ step }) {
  const on = ONBOARDING_PROGRESS[step];
  return (
    <div className="ob-progress" role="img" aria-label={F.stepLabel(on, ONBOARDING_PROGRESS_TOTAL)}>
      {Array.from({ length: ONBOARDING_PROGRESS_TOTAL }, (_, i) => <span key={i} className={i < on ? 'is-on' : ''} />)}
    </div>
  );
}

/**
 * @param {{
 *   step: import('@plot/core/onboardingSetup.js').OnboardingStep,
 *   firstName: string, saving: boolean, saveError: string | null,
 *   canGoBack: boolean, onBack: () => void, onSkip: () => void,
 *   seed: { query: string, onQuery: (q: string) => void, searching: boolean, items: any[], selectedIds: Set<number>,
 *           searchFailed?: boolean, onRetrySearch?: () => void, trendingFailed?: boolean, onRetryTrending?: () => void,
 *           count: number, onToggle: (item: any) => void, onContinue: () => void, onSwitch: () => void },
 *   importStep: { start: ReturnType<typeof import('../hooks/useImportStart.js').useImportStart>,
 *                 onContinue: () => void, onLater: () => void },
 *   services: { list: Array<{ id: number, name: string, logo_path: string | null }> | null, error: boolean,
 *               selectedIds: number[], onToggle: (id: number) => void, region: string, editingRegion: boolean,
 *               onEditRegion: () => void, onRegion: (code: string) => void, onRegionDone: () => void,
 *               onContinue: () => void },
 * }} props
 */
export default function OnboardingScreen({ step, firstName, saving, saveError, canGoBack, onBack, onSkip, seed, importStep, services }) {
  const regionName = REGIONS.find(r => r.code === services.region)?.name || services.region;
  const columnClass = step === 'seed' ? 'ob-column ob-column--wide' : step === 'services' ? 'ob-column ob-column--services' : step === 'import' ? 'ob-column ob-column--import' : 'ob-column';

  // ── Tile load timing for reliability gate ──
  // Clock starts when the seed step mounts (before TMDB data arrives). Only
  // measures tiles whose <img> intersects the initial viewport (the grid uses
  // loading="lazy", so offscreen images never fire). loadedCount counts images
  // that loaded with pixels (naturalWidth > 0); errored images are settled but
  // not loaded. Emits once, with a 10 s hard timeout.
  const tileTimerRef = useRef({ started: false, fired: false, startMs: 0 });
  const gridRef = useRef(null);
  useEffect(() => {
    const timer = tileTimerRef.current;
    if (step !== 'seed' || timer.fired) return undefined;
    if (!timer.started) {
      timer.started = true;
      timer.startMs = performance.now();
    }
    const gridEl = gridRef.current;
    // Items not yet rendered: start (or continue) a timeout. When items arrive
    // React re-runs this effect, the cleanup clears this timeout, and the branch
    // below sets up per-image listeners.
    if (!gridEl || !seed.items.length) {
      const earlyTimeout = setTimeout(() => {
        if (!timer.fired) {
          timer.fired = true;
          track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
            step: 'seed', tileCount: 0, loadedCount: 0,
            startMs: timer.startMs, endMs: performance.now(), timedOut: true,
          }));
        }
      }, TILE_LOAD_TIMEOUT_MS);
      return () => clearTimeout(earlyTimeout);
    }
    // Measure only images visible in the initial viewport.
    const viewH = window.innerHeight;
    const viewW = window.innerWidth;
    const allImgs = gridEl.querySelectorAll('img');
    const imgs = [];
    for (const img of allImgs) {
      const r = img.getBoundingClientRect();
      if (r.bottom > 0 && r.top < viewH && r.right > 0 && r.left < viewW) imgs.push(img);
    }
    const tileCount = imgs.length;
    if (tileCount === 0) {
      // All tiles offscreen or no poster_path at all.
      timer.fired = true;
      track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
        step: 'seed', tileCount: 0, loadedCount: 0,
        startMs: timer.startMs, endMs: performance.now(), timedOut: false,
      }));
      return undefined;
    }
    let settled = 0;
    let loaded = 0;
    const check = (img) => {
      settled++;
      if (img.naturalWidth > 0) loaded++;
      if (settled >= tileCount && !timer.fired) {
        timer.fired = true;
        track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
          step: 'seed', tileCount, loadedCount: loaded,
          startMs: timer.startMs, endMs: performance.now(), timedOut: false,
        }));
      }
    };
    for (const img of imgs) {
      if (img.complete) { check(img); }
      else {
        img.addEventListener('load', () => check(img), { once: true });
        img.addEventListener('error', () => check(img), { once: true });
      }
    }
    const timeout = setTimeout(() => {
      if (!timer.fired) {
        timer.fired = true;
        track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
          step: 'seed', tileCount, loadedCount: loaded,
          startMs: timer.startMs, endMs: performance.now(), timedOut: true,
        }));
      }
    }, TILE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [step, seed.items.length]);

  return (
    <div className={`ob-page${step === 'seed' ? ' ob-page--fixed' : ''}`}>
      <div className="ob-topbar">
        <div className="ob-topbar-logo"><PlotLogo /></div>
        <button type="button" className="ob-skip" disabled={saving} onClick={onSkip}>{F.skip}</button>
      </div>

      <div className={columnClass}>
        <Progress step={step} />
        {canGoBack && (
          <button type="button" className="ob-back" onClick={onBack} aria-label={F.goBack}>
            <Chevron left className="ob-back-icon" />{COMMON.back}
          </button>
        )}

        {/* ── 1 · Save a few, or switch ── */}
        {step === 'seed' && (
          <>
            <div className="ob-head ob-head--center ob-head--wide">
              <h1 className="ob-title">{F.seed.title(firstName)}</h1>
              <p className="ob-sub">{F.seed.subtitle}</p>
            </div>
            <ImportPill pill={importStep.start.pill} />
            <button type="button" className="ob-switch" onClick={seed.onSwitch}>
              <span className="ob-switch-marks" aria-hidden="true">{['letterboxd', 'netflix', 'trakt'].map(id => findImportSource(id)).filter(Boolean).map(src => <span key={src.id}><ImportSourceIcon id={src.id} name={src.name} size={26} /></span>)}</span>
              <span className="ob-switch-text"><strong>{F.seed.switchingLead}</strong> {F.seed.switchingBody}</span>
              <Chevron />
            </button>
            <div className="ob-search">
              <svg className="ob-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input
                className="onboarding-input"
                aria-label={F.step2.searchPlaceholder}
                placeholder={F.step2.searchPlaceholder}
                value={seed.query}
                onChange={e => seed.onQuery(e.target.value)}
              />
              {seed.query && (
                <button type="button" className="search-input-clear" onClick={() => seed.onQuery('')} aria-label={F.clearSearch}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
              )}
            </div>
            {/* A failed load says so and offers Retry; the grid under it stays usable. */}
            {(seed.searchFailed || seed.trendingFailed) && (
              <div className="ob-load-error" role="status">
                <span>{seed.searchFailed ? F.seed.searchError : F.seed.trendingError}</span>
                <button type="button" onClick={seed.searchFailed ? seed.onRetrySearch : seed.onRetryTrending}>{F.seed.retry}</button>
              </div>
            )}
            <div className="ob-grid-scroll">
            {/* A search that worked and matched nothing. */}
            {!!seed.query.trim() && !seed.searching && !seed.searchFailed && seed.items.length === 0 && (
              <p className="ob-empty" role="status">{F.seed.noResults}</p>
            )}
            <div className="ob-grid" ref={gridRef}>
              {seed.items.length === 0 && !seed.query.trim() && !seed.trendingFailed ? (
                /* Skeleton placeholders while trending loads, so the grid
                   never sits as blank boxes. 18 = 3 rows of 6 on desktop,
                   6 rows of 3 on mobile. */
                Array.from({ length: 18 }, (_, i) => (
                  <div key={i} className="ob-poster ob-poster--skeleton" aria-hidden="true" />
                ))
              ) : (
                seed.items.map(item => {
                  const on = seed.selectedIds.has(item.id);
                  const title = item.title || item.name || F.untitled;
                  return (
                    <button
                      key={`${item.media_type}-${item.id}`}
                      type="button"
                      className={`ob-poster${on ? ' is-on' : ''}`}
                      onClick={() => seed.onToggle(item)}
                      aria-pressed={on}
                      aria-label={`${on ? F.step2.remove : F.step2.add} ${title}`}
                    >
                      {item.poster_path && <img src={posterUrl(item.poster_path, 'w185')} alt="" loading="lazy" />}
                      {on && <span className="ob-poster-tint" />}
                      <span className="ob-poster-mark"><Icon name="bookmark" filled={on} /></span>
                    </button>
                  );
                })
              )}
            </div>
            </div>
            <div className="ob-foot ob-foot--end">
              {saveError && <p className="ob-error">{saveError}</p>}
              <button type="button" className="onboarding-cta" disabled={seed.count === 0} onClick={seed.onContinue}>
                {seed.count === 0 ? F.seed.tapAFew : F.seed.continueWith(seed.count)}
              </button>
            </div>
          </>
        )}

        {/* ── 1b · Bring my history over ── */}
        {step === 'import' && (() => {
          const { start } = importStep;
          const running = start.current;
          const S = F.importSources;
          return (
            <>
              <ImportPill pill={start.pill} />
              <div className="ob-head ob-head--center">
                <h1 className="ob-title">{start.jobs.length ? S.addAnotherTitle : S.title}</h1>
                {!start.jobs.length && <p className="ob-sub">{S.subtitle}</p>}
              </div>
              <ImportSourceLanes jobs={start.jobs} current={running} connectedIds={start.connectedIds} onPick={start.pick} onDropFiles={(id, files) => start.attachFiles(files, id)} />
              <div className="ob-note"><Check /><span>{running ? S.queuedNote(importSourceName(running.source)) : S.note}</span></div>
              {saveError && <p className="ob-error">{saveError}</p>}
              <div className="ob-foot ob-foot--plain">
                {start.jobs.length
                  ? <button type="button" className="onboarding-cta" onClick={importStep.onContinue} disabled={saving}>{F.continueArrow}</button>
                  : <button type="button" className="isp-link isp-link--later" onClick={importStep.onLater} disabled={saving}>{S.later}</button>}
              </div>
              <ImportSourceDialog start={start} onContinue={importStep.onContinue} onAddAnother={start.addAnother} quiet />
            </>
          );
        })()}

        {/* ── 2 · Where do you watch ── */}
        {step === 'services' && (
          <>
            <ImportPill pill={importStep.start.pill} />
            <div className="ob-head ob-head--center">
              <h1 className="ob-title">{F.services.title}</h1>
              <p className="ob-sub">{F.services.subtitle}</p>
            </div>
            {services.error ? (
              <p className="ob-region">{F.services.loadError}</p>
            ) : !services.list ? (
              // No loader in onboarding: hold the space until the services arrive.
              <div style={{ minHeight: 200 }} aria-busy="true" />
            ) : (
              <div className="ob-services">
                {services.list.map(s => {
                  const on = services.selectedIds.includes(s.id);
                  return (
                    <button key={s.id} type="button" className={`ob-service${on ? ' is-on' : ''}`} onClick={() => services.onToggle(s.id)} aria-pressed={on}>
                      {s.logo_path && <img src={logoUrl(s.logo_path, 'w92')} alt="" />}
                      <span className="ob-service-name">{s.name}</span>
                      {on && <span className="ob-service-check"><Check /></span>}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="ob-region">
              {services.editingRegion ? (
                <label>
                  {F.services.regionLabel}
                  <select
                    value={services.region}
                    autoFocus
                    onChange={e => services.onRegion(e.target.value)}
                    onBlur={services.onRegionDone}
                  >
                    {REGIONS.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
                  </select>
                </label>
              ) : (
                <>{F.services.regionLine(regionName)} <button type="button" onClick={services.onEditRegion}>{F.services.changeRegion}</button></>
              )}
            </div>
            <div className="ob-foot ob-foot--plain">
              {saveError && <p className="ob-error">{saveError}</p>}
              <button type="button" className="onboarding-cta" onClick={services.onContinue} disabled={saving}>{F.continueArrow}</button>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
