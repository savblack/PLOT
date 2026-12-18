// The three covers beside the sign-in and sign-up forms (Figma "Web / Sign in"
// and "Web / Create account"; Stage B). It takes the place of AuthShelf.jsx
// while STAGE_B_ENABLED is on, and keeps that shelf's speed rules (issue
// 1596): one TMDB request, nothing fetched on phones where the panel is
// hidden, and fixed-size tiles so nothing shifts when the posters arrive.
import { useEffect, useState } from 'react';
import { loadNewThisWeek } from '@plot/core/newThisWeek.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { AUTH_PAGE } from '../../copy/authPage.js';
import { posterUrl } from '../../utils/images.js';
import { TABLET_QUERY } from '../../hooks/useWide.js';
import './AuthStageB.css';

const KINDS = ONBOARDING_FLOW.pick5.kinds;
const COVER_COUNT = 3;
const EMPTY = Array.from({ length: COVER_COUNT }, (_, i) => ({ key: `empty-${i}` }));

/** @param {{ titles?: import('@plot/core/newThisWeek.js').NewThisWeekTitle[] | null }} props  `titles` lets a story draw it without a request. */
export default function AuthCoversStageB({ titles: given = null }) {
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    if (given || typeof window === 'undefined' || !window.matchMedia) return undefined;
    const query = window.matchMedia(TABLET_QUERY);
    let cancelled = false;
    let started = false;
    const start = () => {
      if (started || !query.matches) return;
      started = true;
      loadNewThisWeek().then((picked) => { if (!cancelled) setLoaded(picked); });
    };
    start();
    query.addEventListener?.('change', start);
    return () => { cancelled = true; query.removeEventListener?.('change', start); };
  }, [given]);

  const titles = given ?? loaded;
  const tiles = titles?.length ? titles.slice(0, COVER_COUNT).map(t => ({ ...t, key: `${t.mediaType}:${t.id}` })) : EMPTY;

  return (
    <aside className="auth-visual auth-covers" aria-label={AUTH_PAGE.newThisWeek}>
      <ul className="auth-covers-row">
        {tiles.map(tile => (
          <li key={tile.key} className="auth-covers-item">
            <div className="auth-covers-art">
              {tile.posterPath && <img src={posterUrl(tile.posterPath, 'w342')} alt="" decoding="async" fetchPriority="low" />}
              {tile.title && <span className="auth-covers-kind">{KINDS[tile.mediaType]}</span>}
            </div>
            <p className="auth-covers-title">{tile.title || ' '}</p>
            <p className="auth-covers-meta">{tile.title ? KINDS[tile.mediaType] : ' '}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}
