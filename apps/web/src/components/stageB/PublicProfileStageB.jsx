// The profile page at /u/:username while STAGE_B_ENABLED is on: the data and
// the saves behind PublicProfileStageBView.jsx. When the person looking is the
// owner it hands the same loaded profile to ProfileStageB.jsx instead.
//
// What a visitor may see is decided where it always was: usePublicProfile
// loads only what the database lets this viewer read, and
// @plot/core/publicProfileLayout.js applies the owner's section switches. No
// query, permission or save here is new; they are the live page's
// (pages/PublicProfilePage.jsx), which this replaces only while the switch is on.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { buildProfileShareUrl } from '@plot/core/sharing.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { profileStats, profileViewerState } from '@plot/core/profileStageB.js';
import { useBlocks } from '@plot/core/useBlocks.js';
import { useApp } from '../../hooks/useApp.js';
import { usePublicProfile } from '../../hooks/usePublicProfile.js';
import { useFollows } from '../../hooks/useFollows.js';
import { useShare } from '../../hooks/useShare.js';
import { EVENTS } from '../../lib/analytics.js';
import UserModerationMenu from '../UserModerationMenu.jsx';
import ProfileStageB, { FollowListDialog } from './ProfileStageB.jsx';
import { useProfilePage } from './useProfilePageStageB.js';
import PublicProfileStageBView from './PublicProfileStageBView.jsx';

export default function PublicProfileStageB() {
  const { username = '' } = useParams();
  const { user: viewer } = useApp();
  const navigate = useNavigate();
  const data = usePublicProfile(username, viewer?.id);
  const { loading, profile, locked } = data;
  const follows = useFollows(profile?.id, viewer?.id, profile?.follow_status ?? null);
  const blocks = useBlocks(viewer?.id);
  const { share, copied } = useShare();
  const page = useProfilePage({ profile, data, locked });
  const [people, setPeople] = useState(null);

  const viewerState = profileViewerState({
    viewerId: viewer?.id, profileId: profile?.id, isPublic: !!profile?.is_public, status: follows.status, canFollow: follows.canFollow,
  });
  if (viewerState === 'own') return <ProfileStageB data={data} follows={follows} />;

  // Through the shared share primitive, so it is counted (profile_shared) like the live button.
  const shareProfile = () => {
    if (!profile) return;
    share({
      url: buildProfileShareUrl({ username: profile.username }),
      title: `${page.name} on Plot`,
      text: SHARING.profileText(page.name),
      event: EVENTS.PROFILE_SHARED,
      eventProps: { profile_id: profile.id },
    });
  };

  return (
    <>
      <PublicProfileStageBView
        loading={loading}
        notFound={!loading && !profile}
        {...page}
        username={page.username || username.replace(/^@/, '')}
        followers={follows.followers}
        stats={profileStats({ watchCount: data.watchCount, followers: follows.followers, following: follows.following, locked })}
        viewerState={viewerState}
        followBusy={follows.busy}
        onFollow={follows.follow}
        onUnfollow={follows.unfollow}
        onJoin={() => navigate(`/signup?ref=${encodeURIComponent(profile?.username || '')}&src=profile`)}
        onSignIn={() => navigate('/login')}
        onCreateAccount={() => navigate('/signup')}
        onShare={shareProfile}
        shareCopied={copied}
        locked={locked}
        onOpenPeople={setPeople}
        menu={profile && viewer && (
          // Report and block, wherever another account's content is shown. Both
          // refreshes matter: blocking makes the profile stop loading at all.
          <UserModerationMenu
            targetId={profile.id}
            targetName={page.name}
            surface="profile"
            viewerId={viewer.id}
            blocks={blocks}
            onChanged={() => { follows.refresh(); data.refresh(); }}
          />
        )}
      />
      {people && profile && (
        <FollowListDialog kind={people} targetId={profile.id} viewerId={viewer?.id} onClose={() => setPeople(null)} />
      )}
    </>
  );
}
