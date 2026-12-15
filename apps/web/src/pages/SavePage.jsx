import { SHARING } from '@plot/core/copy/sharing.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@plot/core/supabase.js';
import { tmdb } from '@plot/core/tmdb.js';
import { writePendingSave, skipsSavePreview } from '../utils/pendingSave.js';
import { parsePicksParam, writePendingPicks } from '../utils/pendingPicks.js';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import { SAVE_PAGE } from '../copy/savePage.js';
import { isKnownAccountBrowser } from '../utils/accountRecognition.js';
import PlotLogo from '../components/PlotLogo.jsx';
import { safeImageSrc } from '../utils/safeImageSrc.js';

/**
 * /save?media_type=movie&tmdb_id=12345
 *
 * Entry point for "Save to watchlist" links that live OUTSIDE the app (the
 * weekly newsletter, the public chart page, a shared title). This page never
 * adds the title itself — it records the intent (localStorage, survives the
 * signup round-trip) and hands off to the authenticated app. Editorial links
 * open the exact title so the viewer can choose a destination; direct shares
 * retain the existing one-click watchlist save.
 *
 * Three audiences:
 *  - Logged-in  → straight into the app shell; the processor opens or saves it.
 *  - Recognised, logged-out browser → the same title preview, with sign-in as
 *    the primary action. Recognition is a local boolean, never account data.
 *  - New browser → the title preview with account creation as the primary CTA.
 */
// The poster path is read back from the page (the server-embedded title), so
// it is checked against TMDB's shape ("/abc123.jpg") rather than trusted.
const TMDB_POSTER_PATH = /^\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|svg)$/;
const posterUrl = (path) => (typeof path === 'string' && TMDB_POSTER_PATH.test(path) ? `https://image.tmdb.org/t/p/w342${path}` : null);
const yearOf = (t) => (t?.release_date || t?.first_air_date || '').slice(0, 4);
const serverTitle = (intent) => {
  const script = document.getElementById('plot-save-title');
  if (!script) return null;
  try {
    const title = JSON.parse(script.textContent || 'null');
    return title?.id === intent.tmdb_id && title?.type === intent.media_type ? title : null;
  } catch {
    return null;
  }
};

// Movies show runtime ("2h 35m"); series show season count ("3 seasons") —
// whichever the TMDB record carries.
function durationLabel(t) {
  if (t?.runtime) {
    const h = Math.floor(t.runtime / 60);
    const m = t.runtime % 60;
    return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
  }
  if (t?.number_of_seasons) {
    const s = t.number_of_seasons;
    return `${s} season${s === 1 ? '' : 's'}`;
  }
  return null;
}

export default function SavePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const handled = useRef(false);
  // 'checking' → deciding; 'preview' → logged-out preview shown.
  const [phase, setPhase] = useState('checking');
  const [title, setTitle] = useState(null);
  const [returning, setReturning] = useState(false);
  const src = params.get('src') || 'save';
  const articleSlug = src === 'whats_on_article' ? params.get('utm_content') : null;
  const signupHref = `/signup?${new URLSearchParams({
    src,
    ...(articleSlug ? { utm_content: articleSlug } : {}),
  }).toString()}`;

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    // Try before sign-up: the theplot.tv homepage sends a visitor's picked
    // titles as ?picks=movie-1,tv-2. They just chose these, so there is no
    // preview: store them and go straight to the app, sign-in or signup, where
    // the signup page shows them back (AuthPage's "Nice picks" header).
    if (params.has('picks')) {
      const picks = writePendingPicks(parsePicksParam(params.get('picks')));
      if (!picks) {
        navigate('/home', { replace: true });
        return;
      }
      const signedOutRoute = () => (isKnownAccountBrowser() ? '/login' : signupHref);
      supabase.auth.getSession()
        .then(({ data: { session } }) => navigate(session ? '/home' : signedOutRoute(), { replace: true }))
        .catch(() => navigate(signedOutRoute(), { replace: true }));
      return;
    }

    const intent = writePendingSave({
      tmdb_id: params.get('tmdb_id'),
      media_type: params.get('media_type'),
      source: src,
    });

    // Malformed link — nothing to save, just drop the user into the app.
    if (!intent) {
      navigate('/home', { replace: true });
      return;
    }

    // The handled ref (not a cleanup flag) guards against React StrictMode's
    // double-invoke, so we must NOT cancel this async work on unmount — the
    // second mount is guarded out, and cancelling would strand the loader.
    supabase.auth.getSession().then(({ data: { session } }) => {
      // Authenticated users go straight to the app shell, where the processor
      // opens the title (editorial) or completes the save (direct share).
      if (session) {
        navigate('/home', { replace: true });
        return;
      }
      const knownAccount = isKnownAccountBrowser();
      // They just read this title on its own page, so skip the repeat preview.
      // The intent is already stored and survives the signup or sign-in trip.
      if (skipsSavePreview(src)) {
        navigate(knownAccount ? '/login' : signupHref, { replace: true });
        return;
      }
      setReturning(knownAccount);
      const initialTitle = serverTitle(intent);
      if (initialTitle) {
        setTitle(initialTitle);
        setPhase('preview');
        return;
      }
      // The Pages Function already looked up the title for share metadata.
      // Fall back to the client lookup when that server lookup failed or this
      // page was reached through client-side navigation.
      tmdb.getDetails(intent.media_type, intent.tmdb_id)
        .then(({ ok, data }) => setTitle(ok ? data : null))
        .catch(() => {})
        .finally(() => setPhase('preview'));
    }).catch(() => {
      setReturning(isKnownAccountBrowser());
      setPhase('preview');
    });
  }, [params, navigate, src, signupHref]);

  if (phase !== 'preview') {
    return (
      <div className="app-boot-loader">
        <PlotLoader />
      </div>
    );
  }

  const name = title?.title || title?.name || null;
  const year = title?.year || yearOf(title);
  const poster = posterUrl(title?.poster_path);
  const overview = title?.overview
    ? (title.overview.length > 200 ? `${title.overview.slice(0, 197)}…` : title.overview)
    : null;

  const rating = title?.vote_average > 0 ? title.vote_average.toFixed(1) : null;
  const genreStr = (title?.genres || []).slice(0, 2).map((g) => g.name).join(' · ');
  const durationStr = durationLabel(title);
  const metaTail = [genreStr || null, durationStr].filter(Boolean).join(' · ');

  return (
    <div className="save-preview">
      <style>{styles}</style>
      <Link to="/" className="save-brand" aria-label="plot"><PlotLogo inherit aria-hidden="true" /></Link>

      <div className="save-inner">
        {poster
          ? <img className="save-poster" src={safeImageSrc(poster)} alt={name ? `${name} poster` : ''} />
          : <div className="save-poster save-poster--empty" aria-hidden="true" />}

        <p className="save-kicker">{returning ? SHARING.returningKicker : SHARING.previewKicker(src)}</p>
        <h1 className="save-title">
          {name || SAVE_PAGE.thisTitleFallback}
          {year && <span className="save-year"> ({year})</span>}
        </h1>

        {(rating || metaTail) && (
          <p className="save-meta">
            {rating && <><span className="save-star">★</span> {rating}{metaTail ? ' · ' : ''}</>}
            {metaTail}
          </p>
        )}

        {overview && <p className="save-overview">{overview}</p>}

        <div className="save-actions">
          {returning ? (
            <>
              <Link to="/login" className="btn btn-primary">{SHARING.signInToSave}</Link>
              <Link to={signupHref} className="btn btn-secondary">{SHARING.createAccount}</Link>
            </>
          ) : (
            <>
              <Link to={signupHref} className="btn btn-primary">{SHARING.signupToSave}</Link>
              <Link to="/login" className="btn btn-secondary">Sign in</Link>
            </>
          )}
        </div>

        <p className="save-rule">{returning ? SHARING.returningBenefit : SHARING.previewBenefit}</p>
      </div>
    </div>
  );
}

const styles = `
  .save-preview {
    min-height: 100dvh;
    display: flex; flex-direction: column; align-items: center; text-align: center;
    padding: clamp(2rem, 6vh, 3.5rem) 1.25rem 3rem;
    background: var(--bg);
  }
  .save-brand {
    font-family: var(--font-display); font-size: 1.5rem; font-weight: 400;
    letter-spacing: -0.05em; color: var(--text-primary);
    margin-bottom: clamp(1.5rem, 4vh, 2.4rem); text-decoration: none;
  }
  .save-inner { width: 100%; max-width: 440px; }
  .save-poster {
    width: 156px; aspect-ratio: 2/3; object-fit: cover; display: block;
    margin: 0 auto 1.35rem; border-radius: 8px;
    border: 1px solid var(--border); background: var(--surface-raised);
  }
  .save-kicker {
    font-size: 0.68rem; letter-spacing: 0.2em; text-transform: uppercase;
    color: var(--text-secondary); margin: 0;
  }
  .save-title {
    font-family: var(--font-display); font-weight: 400;
    font-size: clamp(2.1rem, 6vw, 3rem); line-height: 1.02; letter-spacing: -0.02em;
    margin: 0.35rem 0 0.65rem; color: var(--text-primary); text-wrap: balance;
  }
  .save-year { opacity: 0.5; }
  .save-meta {
    font-size: 0.82rem; color: var(--text-secondary); letter-spacing: 0.01em;
    margin: 0 0 1.15rem;
  }
  .save-meta .save-star { color: var(--rating); }
  .save-overview {
    max-width: 44ch; margin: 0 auto 1.5rem;
    font-size: 0.95rem; line-height: 1.6; color: var(--text-secondary);
  }
  .save-actions { display: flex; gap: 0.7rem; align-items: center; justify-content: center; flex-wrap: wrap; }
  .save-rule {
    margin: clamp(1.6rem, 4vh, 2.2rem) auto 0; max-width: 320px;
    border-top: 1px solid var(--border); padding-top: 0.9rem;
    font-size: 0.75rem; color: var(--text-secondary);
  }
`;
