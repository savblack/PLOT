// For You: the data and the writes behind ForYouView.jsx. The feed, its rules
// and its copy are shared with the iPhone app through @plot/core/useForYou.js.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { tmdb } from '@plot/core/tmdb.js';
import { useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { useForYou } from '@plot/core/useForYou.js';
import { firstSentence, forYouMeta, forYouPersonalSeenKey, isPersonalPick } from '@plot/core/forYou.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import UpgradeSheet from '../UpgradeSheet.jsx';
import { ONBOARDING_FLOW } from '../../copy/onboardingFlow.js';
import { useApp } from '../../hooks/useApp.js';
import { localDateStr } from '../../utils/date.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { track } from '../../lib/analytics.js';
import ForYouView from './ForYouView.jsx';

const F = FOR_YOU;
// Movies and shows by their chip, books, games and anime by what they are.
const KINDS = { ...ONBOARDING_FLOW.pick5.kinds, ...CATALOG_SEARCH.kind };
const STORAGE = { getItem: (k) => readStorage(k), setItem: writeStorage };
const getTitleDetails = (type, id) => (type === 'tv' ? tmdb.getTVDetails(id) : tmdb.getMovieDetails(id));

export default function ForYouStageB() {
  const { openPanel, watchlist, watching, history, user, planAccess } = useApp();
  const navigate = useNavigate();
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
  // Books, games and anime: the same library read Home and the Library share.
  const media = useMediaLibrary({ signedIn: Boolean(userId), userId });
  // `/for-you?filter=new` opens on the New chip: where /new-releases now lands.
  const [searchParams] = useSearchParams();
  const feed = useForYou({ tmdb, userId, storage: STORAGE, history, watchlist, watching, recs, track, media, access: planAccess, initialFilter: searchParams.get('filter') });
  const [lockOpen, setLockOpen] = useState(false);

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

  // No Premium controls are offered here: the four that were advertised
  // (advanced filters, mood, media mix, the titles behind each pick) were never
  // built, so a member got nothing for them (22 Dec 2026). A pick the free
  // plan does not keep is shown with a Premium lock in place of its saves
  // (Savannah, 23 Dec 2026); the lock opens the Premium sheet, which reports
  // the all_media gate.
  return (
    <>
      <ForYouView
        feed={feed}
        kinds={KINDS}
        meta={meta}
        overview={overview}
        taste={feed.taste}
        showPersonal={showPersonal}
        onOpen={(item) => (current?.catalog && item.id === current.item.id ? navigate(mediaItemPath(item.id)) : openPanel(item.id, item.media_type, 'for_you'))}
        onHome={() => navigate('/home')}
        onLocked={() => setLockOpen(true)}
      />
      {lockOpen && <UpgradeSheet reason="allMedia" onClose={() => setLockOpen(false)} />}
    </>
  );
}
