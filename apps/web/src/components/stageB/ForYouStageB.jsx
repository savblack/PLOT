// For You: the data and the writes behind ForYouView.jsx. The feed, its rules
// and its copy are shared with the iPhone app through @plot/core/useForYou.js.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { tmdb } from '@plot/core/tmdb.js';
import { useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { useForYou } from '@plot/core/useForYou.js';
import { firstSentence, forYouMeta, forYouPersonalSeenKey, FOR_YOU_PREMIUM_CONTROLS, isPersonalPick } from '@plot/core/forYou.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { ONBOARDING_FLOW } from '../../copy/onboardingFlow.js';
import { useApp } from '../../hooks/useApp.js';
import { localDateStr } from '../../utils/date.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { premiumPlansPath } from '../../utils/premiumExplore.js';
import { track } from '../../lib/analytics.js';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import Icon from '../Icon.jsx';
import ForYouView from './ForYouView.jsx';

const F = FOR_YOU;
const KINDS = ONBOARDING_FLOW.pick5.kinds;
const STORAGE = { getItem: (k) => readStorage(k), setItem: writeStorage };
const getTitleDetails = (type, id) => (type === 'tv' ? tmdb.getTVDetails(id) : tmdb.getMovieDetails(id));

/** "More control over your feed": what Premium adds, and the way to its page. */
export function ForYouPremiumDialog({ onSee, onClose }) {
  return (
    <ResponsiveDialog title={F.premium.title} onClose={onClose}>
      <p className="fy-premium-body">{F.premium.body}</p>
      <ul className="fy-premium-list">
        {FOR_YOU_PREMIUM_CONTROLS.map(control => (
          <li key={control} className="fy-chip fy-chip--locked">
            <span>{F.controls[control]}</span>
            <Icon name="spark" size={12} filled className="fy-spark" />
          </li>
        ))}
      </ul>
      <div className="fy-premium-actions">
        <button type="button" className="fy-btn fy-btn--accent" onClick={onSee}>{F.premium.see}</button>
        <button type="button" className="fy-btn fy-btn--quiet" onClick={onClose}>{F.premium.notNow}</button>
      </div>
    </ResponsiveDialog>
  );
}

export default function ForYouStageB() {
  const { openPanel, watchlist, watching, history, profile, user } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const userId = user?.id ?? null;

  const listsReady = !history.loading && !watchlist.loading && !watching.loading;
  const recs = useRecommendationShelves({
    history: history.entries,
    watchlist: watchlist.items,
    watching: watching.items,
    fetchDetails: getTitleDetails,
    today: localDateStr(),
    enabled: listsReady,
    userId,
    storage: STORAGE,
  });
  const feed = useForYou({ tmdb, userId, storage: STORAGE, history, watchlist, watching, recs, track });

  const { current, details, genreNames } = feed;
  const meta = useMemo(
    () => (current ? forYouMeta(current, { details, genreNames, seasons: F.seasons, episodes: F.episodes }) : []),
    [current, details, genreNames],
  );
  const overview = current ? firstSentence(current.item.overview || details?.overview) : '';

  // "Picks are getting personal" shows once on this device: on the first pick
  // drawn from the viewer's own titles, until they move on.
  const [personalNew] = useState(() => !!userId && !readStorage(forYouPersonalSeenKey(userId)));
  const showPersonal = personalNew && feed.index === 0 && feed.filter === 'all' && isPersonalPick(current);
  useEffect(() => {
    if (showPersonal && userId) writeStorage(forYouPersonalSeenKey(userId), '1');
  }, [showPersonal, userId]);

  const [control, setControl] = useState(/** @type {string | null} */ (null));
  const { openControl } = feed;
  const onControl = useCallback((name) => { openControl(name); setControl(name); }, [openControl]);
  const seePremium = useCallback(() => {
    setControl(null);
    navigate(premiumPlansPath(`${location.pathname}${location.search}`));
  }, [navigate, location.pathname, location.search]);

  return (
    <>
      <ForYouView
        feed={feed}
        kinds={KINDS}
        meta={meta}
        overview={overview}
        taste={feed.taste}
        premium={isPremiumProfile(profile)}
        showPersonal={showPersonal}
        onOpen={(item) => openPanel(item.id, item.media_type, 'for_you')}
        onControl={onControl}
        onHome={() => navigate('/home')}
      />
      {control && <ForYouPremiumDialog onSee={seePremium} onClose={() => setControl(null)} />}
    </>
  );
}
