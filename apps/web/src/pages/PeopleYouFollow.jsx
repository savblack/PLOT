// People you follow (Settings): the actors and directors someone follows,
// as a grid of photo cards (the photo and name open their page) with
// Unfollow on each. The same page shell as Library and a person's page. The list and the store are
// @plot/core/usePeopleFollows.js; unfollowing works on any plan, so a lapsed
// subscription can still tidy up. iPhone: apps/mobile/app/(app)/people-you-follow.tsx.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { followingList, useFollowedPhotos, usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { PEOPLE as P } from '@plot/core/copy/people.js';
import { COMMON } from '../copy/common.js';
import { useApp } from '../hooks/useApp.js';
import { profileUrl } from '../utils/images.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import Icon from '../components/Icon.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import './TalentPage.css';
import './PeopleYouFollow.css';

/**
 * Render only, so Storybook can draw every state.
 * @param {{
 *   people: Array<{ id: number, name: string, profilePath: string | null, knownFor: string | null }>,
 *   loading: boolean, failed: boolean, lapsed: boolean, busyId: number | null, failedId: number | null,
 *   onBack: () => void, onOpen: ((id: number) => void) | null, onUnfollow: (id: number) => void, onRetry: () => void,
 *   image?: (path: string | null) => string | null,
 * }} props
 */
export function PeopleYouFollowView({ people, loading, failed, lapsed, busyId, failedId, onBack, onOpen, onUnfollow, onRetry, image = (path) => profileUrl(path, 'w185') }) {
  return (
    <main className="tp-page">
      <div className="tp-head">
        <div className="tp-title">
          <button type="button" className="tp-back" onClick={onBack} aria-label={COMMON.back}>
            <Icon name="chevronRight" size={22} />
          </button>
          <h1 className="tp-heading">{P.settings.label}</h1>
        </div>
      </div>
      {lapsed && <p className="pyf-note">{P.followList.lapsed}</p>}
      {loading ? (
        <div className="pyf-state"><LoadingSpinner /></div>
      ) : failed ? (
        <div className="pyf-state">
          <p className="pyf-note">{P.followList.loadFailed}</p>
          <button type="button" className="btn btn-secondary btn-sm pyf-action" onClick={onRetry}>{P.followList.tryAgain}</button>
        </div>
      ) : people.length === 0 ? (
        <div className="pyf-state">
          <p className="pyf-empty-title">{P.followList.empty}</p>
          <p className="pyf-note">{P.followList.emptyHint}</p>
        </div>
      ) : (
        <ul className="pyf-grid">
          {people.map(person => {
            const src = image(person.profilePath);
            const face = (
              <span className="pyf-photo">
                {src ? <img src={src} alt="" loading="lazy" /> : <span className="pyf-initial" aria-hidden="true">{person.name.charAt(0)}</span>}
              </span>
            );
            const text = (
              <>
                <span className="pyf-name">{person.name}</span>
                {person.knownFor && <span className="pyf-known">{person.knownFor}</span>}
              </>
            );
            return (
              <li key={person.id} className="pyf-card">
                {onOpen
                  ? <button type="button" className="pyf-open" onClick={() => onOpen(person.id)} aria-label={P.viewLabel(person.name)}>{face}{text}</button>
                  : <span className="pyf-open pyf-open--plain">{face}{text}</span>}
                <button type="button" className="btn btn-secondary btn-sm pyf-action" onClick={() => onUnfollow(person.id)} disabled={busyId === person.id} aria-label={P.followList.unfollowLabel(person.name)}>
                  {P.unfollow}
                </button>
                {failedId === person.id && <span className="pyf-error" role="alert">{P.error}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

export default function PeopleYouFollow() {
  const { user, profile } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const people = usePeopleFollows(user?.id);
  const [busyId, setBusyId] = useState(/** @type {number | null} */ (null));
  const [failedId, setFailedId] = useState(/** @type {number | null} */ (null));
  const premium = profile ? isPremiumProfile(profile) : null;
  const art = useUserArtwork();
  // Each person's photo: the one they chose (Customize artwork), the one saved
  // with the follow, or TMDB's, looked up once (core useFollowedPhotos).
  const list = useFollowedPhotos(followingList(people.follows))
    .map(person => ({ ...person, profilePath: art.path('person', person.id, 'profile') || person.profilePath }));
  const back = () => { if (location.key !== 'default') navigate(-1); else navigate('/settings'); };
  const unfollow = async (id) => {
    setBusyId(id); setFailedId(null);
    const ok = await people.unfollow(id);
    setBusyId(null);
    if (!ok) setFailedId(id);
  };
  if (!user) return null;
  return (
    <PeopleYouFollowView
      people={list}
      loading={people.loading}
      failed={people.failed}
      lapsed={premium === false}
      busyId={busyId}
      failedId={failedId}
      onBack={back}
      onOpen={TALENT_PAGES_ENABLED ? (id) => navigate(`/person/${id}`) : null}
      onUnfollow={unfollow}
      onRetry={people.retry}
    />
  );
}
