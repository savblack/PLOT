import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { COMMON } from '../copy/common.js';
import { useApp } from '../hooks/useApp.js';
import { profileUrl } from '../utils/images.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import CustomizeArtwork from '../components/ArtworkSheet.jsx';
import { tmdb } from '@plot/core/tmdb.js';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { TalentWork } from '../components/TalentCredits.jsx';
import { PersonFollow } from '../components/PeopleFollow.jsx';
import { dedupedScreenCredits, shortBiography } from '../utils/talentCredits.js';
import './TalentPage.css';
import { MEDIA_PANEL } from '../copy/mediaPanel.js';

export default function TalentPage() {
  const { personId } = useParams();
  return <TalentPageContent key={personId} personId={personId} />;
}

function TalentPageContent({ personId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { openPanel } = useApp();
  const art = useUserArtwork();
  const [person, setPerson] = useState(null);
  const [credits, setCredits] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([tmdb.getPersonDetails(personId), tmdb.getPersonCredits(personId)]).then(([details, work]) => {
      if (cancelled) return;
      if (!details || !work) { setError(true); return; }
      setPerson(details);
      setCredits(work);
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [personId]);

  const screenCredits = useMemo(() => dedupedScreenCredits(credits), [credits]);
  // A person has no single parent page: back goes wherever the reader came
  // from in the app, or Home when the page was opened directly.
  const back = () => { if (location.key !== 'default') navigate(-1); else navigate('/home'); };

  if (!person && !error) return <div className="tp-page tp-page--loading"><LoadingSpinner /></div>;
  if (error) return (
    <div className="tp-page">
      <EmptyState title="Couldn’t load talent" body="Check your connection and try again." action={<button className="btn btn-ghost btn-sm" type="button" onClick={() => navigate(-1)}>Go back</button>} />
    </div>
  );

  const image = profileUrl(art.path('person', person.id, 'profile') || person.profile_path, 'h632');
  const knownFor = person.known_for_department || MEDIA_PANEL.talentFallback;
  const biographyPreview = shortBiography(person.biography);
  // The same page as Library and Notifications: a back chevron beside the
  // heading, the heading in the shared page style, Follow as a compact tool on
  // the right; then the portrait, details and the work.
  return (
    <main className="tp-page">
      <div className="tp-head">
        <div className="tp-title">
          <button type="button" className="tp-back" onClick={back} aria-label={COMMON.back}>
            <Icon name="chevronRight" size={22} />
          </button>
          <h1 className="tp-heading">{person.name}</h1>
        </div>
        <div className="tp-tools"><PersonFollow person={person} withNote={false} /></div>
      </div>
      <section className="tp-intro">
        <div className="tp-portrait">
          {image ? <img src={image} alt={person.name} /> : <span aria-hidden="true">{person.name?.charAt(0)}</span>}
        </div>
        <div className="tp-about">
          <div className="tp-kicker">{knownFor}</div>
          {person.birthday && <p className="tp-meta">Born {new Date(person.birthday).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
          {person.biography && <p className="tp-bio">{biographyPreview}</p>}
          <CustomizeArtwork mediaType="person" tmdbId={person.id} defaults={{ profile: person.profile_path }} />
        </div>
      </section>
      <TalentWork credits={credits} screenCredits={screenCredits} openPanel={openPanel} emptyText="No screen credits available." />
    </main>
  );
}
