import { useEffect, useState } from 'react';
import { tmdb } from '@plot/core/tmdb.js';
import { AUTH_PAGE } from '../copy/authPage.js';
import { safeImageSrc } from '../utils/safeImageSrc.js';

// The path comes back from a TMDB lookup of an id that arrived in a link, so
// it is checked against TMDB's shape before it becomes an image address.
const TMDB_POSTER_PATH = /^\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;
const posterUrl = (path) => (typeof path === 'string' && TMDB_POSTER_PATH.test(path) ? `https://image.tmdb.org/t/p/w185${path}` : null);

/**
 * The top of the signup page for a visitor who picked titles on the theplot.tv
 * homepage first (try before sign-up): their covers fanned out, how many are
 * waiting, and what an account does for them. Covers are decoration; a title
 * whose poster cannot be fetched keeps a blank card so the count still reads
 * true at a glance.
 *
 * @param {{ picks: Array<{ tmdb_id: number, media_type: 'movie'|'tv' }> }} props
 */
export default function TryListHeader({ picks }) {
  const [posters, setPosters] = useState({});

  useEffect(() => {
    let cancelled = false;
    picks.forEach(({ tmdb_id, media_type }) => {
      tmdb.getDetails(media_type, tmdb_id)
        .then(({ ok, data }) => {
          const url = ok ? posterUrl(data?.poster_path) : null;
          if (url && !cancelled) setPosters((prev) => ({ ...prev, [tmdb_id]: url }));
        })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [picks]);

  const t = AUTH_PAGE.tryList;
  return (
    <div className="auth-header auth-try">
      <div className="auth-try-fan" aria-hidden="true">
        {picks.map(({ tmdb_id }, i) => {
          // Distance from the middle of the fan: it sets the tilt, the drop
          // and which cover sits on top (AuthPage.css).
          const offset = i - (picks.length - 1) / 2;
          const style = { '--fan-offset': offset, zIndex: 10 - Math.round(Math.abs(offset) * 2) };
          return posters[tmdb_id]
            ? <img key={tmdb_id} className="auth-try-cover" style={style} src={safeImageSrc(posters[tmdb_id])} alt="" />
            : <span key={tmdb_id} className="auth-try-cover" style={style} />;
        })}
      </div>
      <p className="auth-try-badge">{t.badge(picks.length)}</p>
      <h1>{t.heading}</h1>
      <p>{t.subheading}</p>
    </div>
  );
}
