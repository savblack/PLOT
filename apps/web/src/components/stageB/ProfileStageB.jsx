// Your own profile: the data and the saves behind ProfileStageBView.jsx.
// PublicProfileStageB.jsx is the page at /u/:username; it loads the profile
// once and hands it here when the person looking is its owner.
//
// Nothing is read or saved in a new way. The profile comes from
// usePublicProfile, the counts from useFollows, the share cards from
// useShareCards, and saving a title is the viewer's own watchlist toggle, the
// same pieces the live page (pages/PublicProfilePage.jsx) uses. What a visitor's
// page needs too is shared: useProfilePageStageB.js and the followers pop-up here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@plot/core/supabase.js';
import { profileJoinedYear, profileStats } from '@plot/core/profileStageB.js';
import { CARD_IDS } from '@plot/core/shareCards.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import { useApp } from '../../hooks/useApp.js';
import { useShareCards } from '../../hooks/useShareCards.js';
import { useSharePreset } from '../../hooks/useSharePreset.js';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import UserList from '../UserList.jsx';
import ProfileStageBView from './ProfileStageBView.jsx';
import ShareCardStageB from './ShareCardStageB.jsx';
import { useProfilePage } from './useProfilePageStageB.js';

const P = PROFILE_STAGE_B;

/** Followers or Following, as a pop-up. The same two lists the live profile opens. */
export function FollowListDialog({ kind, targetId, viewerId, onClose }) {
  const [users, setUsers] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const rpc = kind === 'followers' ? 'list_followers' : 'list_following';
    supabase.rpc(rpc, { p_target: targetId }).then(({ data }) => { if (!cancelled) setUsers(data || []); });
    return () => { cancelled = true; };
  }, [kind, targetId]);
  return (
    <ResponsiveDialog title={kind === 'followers' ? P.followersTitle : P.followingTitle} onClose={onClose}>
      <div style={{ padding: '0 1.25rem 1.5rem' }}>
        {users === null
          ? <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><PlotLoader size="sm" /></div>
          : <UserList users={users} viewerId={viewerId} onNavigate={onClose} empty={kind === 'followers' ? P.noFollowersYet : P.notFollowingAnyoneYet} />}
      </div>
    </ResponsiveDialog>
  );
}

/**
 * @param {{ data: any, follows: { followers: number, following: number } }} props
 *   `data` is what usePublicProfile returned for the viewer's own handle.
 */
export default function ProfileStageB({ data, follows }) {
  const { user: viewer, profile: viewerProfile } = useApp();
  const navigate = useNavigate();
  const [edits, setEdits] = useState({}); // what Edit profile just saved, shown before the next load
  const profile = useMemo(() => (data.profile ? { ...data.profile, ...edits } : null), [data.profile, edits]);
  const page = useProfilePage({ profile, data });
  const [people, setPeople] = useState(null);

  // Share: the sheet opens on Top 5 movies, or on the card a ?share=<card>
  // link names. Owner only (ADR 0001). Nothing loads until it is open.
  const [shareCard, setShareCard] = useState(null); // { id, source } | null
  const [sharePreset, clearSharePreset] = useSharePreset();
  useEffect(() => {
    if (!sharePreset) return;
    setShareCard({ id: sharePreset, source: 'link' }); // eslint-disable-line react-hooks/set-state-in-effect
    clearSharePreset();
  }, [sharePreset, clearSharePreset]);
  const shareCards = useShareCards({ userId: viewer?.id, profile: viewerProfile, enabled: !!shareCard, leadWith: 'top5' });

  // Edit profile is the live pop-up, loaded when asked for. It lives in the
  // live page's file; until that file exports it, Edit profile opens Settings,
  // where the same fields are.
  const [editor, setEditor] = useState(null); // the live page's module, once loaded
  const editRef = useRef(null);
  const openEditor = async () => {
    const live = await import('../../pages/PublicProfilePage.jsx').catch(() => null);
    if (live?.EditProfileModal) setEditor(live);
    else navigate('/settings');
  };

  const stats = profileStats({ watchCount: data.watchCount, followers: follows.followers, following: follows.following, own: true });

  return (
    <>
      <ProfileStageBView
        loading={data.loading}
        {...page}
        joinedYear={profileJoinedYear(viewerProfile?.created_at)}
        stats={stats}
        onSettings={() => navigate('/settings')}
        onEdit={openEditor}
        editRef={editRef}
        onShare={() => setShareCard({ id: CARD_IDS.TOP5_MOVIES, source: 'profile' })}
        onOpenPeople={setPeople}
      />
      {people && profile && (
        <FollowListDialog kind={people} targetId={profile.id} viewerId={viewer?.id} onClose={() => setPeople(null)} />
      )}
      {editor && profile && (
        <>
          <style>{editor.profileStyles}</style>
          <editor.EditProfileModal
            userId={viewer.id}
            current={{ display_name: profile.display_name ?? '', username: profile.username, is_public: !!profile.is_public, avatar_url: profile.avatar_url ?? null, profile_sections: profile.profile_sections ?? null, bio: profile.bio ?? '', links: profile.links ?? {} }}
            favWord={page.favoritesLabel}
            onClose={() => setEditor(null)}
            onSaved={(next) => {
              const renamed = next.username !== profile.username;
              setEdits(now => ({
                ...now,
                display_name: next.display_name,
                username: next.username,
                is_public: next.is_public,
                profile_sections: next.profile_sections,
                bio: next.bio,
                links: next.links,
                ...(next.avatar_url ? { avatar_url: next.avatar_url } : {}),
              }));
              setEditor(null);
              if (renamed) navigate(`/u/${next.username}`, { replace: true });
            }}
          />
        </>
      )}
      {shareCard && (
        <ShareCardStageB
          cards={shareCards.cards}
          loading={shareCards.loading}
          preset={shareCard.id}
          profile={viewerProfile}
          source={shareCard.source}
          onClose={() => setShareCard(null)}
        />
      )}
    </>
  );
}
