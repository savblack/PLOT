/**
 * The profile screen at /u/:username while STAGE_B_ENABLED is on (Figma
 * "Mobile / Public profile"; Stage B). The iPhone counterpart of web's
 * components/stageB/PublicProfileStageB.jsx and PublicProfileStageBView.jsx,
 * shown by app/(app)/u/[username]/index.tsx in place of the current profile.
 * When the person looking is the owner it hands the same loaded profile to
 * ProfileStageB.tsx instead.
 *
 * What a visitor may see is decided where it always was: usePublicProfile
 * loads only what the database lets this viewer read, and
 * @plot/core/publicProfileLayout.js applies the owner's section switches. No
 * query, permission or save here is new; they are the current screen's. The
 * route still sends everyone Home while PUBLIC_PROFILES_ENABLED is off.
 *
 * The top and the shelves are ProfileStageB.tsx's. This file adds what a
 * visitor gets: Follow and Share profile, report and block, the
 * private-account note, and the page for a handle that is not public.
 *
 * Where it departs from web, because this is a phone: the app is only open to
 * someone signed in, so there are no "Join to follow" and "Sign in" buttons,
 * and Share profile opens the system share sheet.
 */
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { profileStats, profileViewerState } from '@plot/core/profileStageB.js';
import { buildProfileShareUrl } from '@plot/core/sharing.js';
import { useBlocks } from '@plot/core/useBlocks.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { EVENTS } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { usePublicProfile } from '../../hooks/usePublicProfile';
import { useFollows } from '../../hooks/useFollows';
import Icon from '../Icon';
import Loader from '../Loader';
import UserModerationMenu from '../UserModerationMenu';
import ProfileStageB, {
  FollowListSheet, makeStyles, PillButton, ProfilePage, ProfileShelves, ProfileTop, TopIconButton, useProfilePage, type PeopleKind,
} from './ProfileStageB';
import { IconChevronLeft } from '../icons';

const P = PROFILE_STAGE_B;

/** `usernameOverride` is the static /profile route showing the signed-in person's own page. */
export default function PublicProfileStageB({ usernameOverride }: { usernameOverride?: string } = {}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const params = useLocalSearchParams<{ username: string }>();
  const username = usernameOverride ?? params.username ?? '';
  const { userId: viewerId } = useAppData();
  const data = usePublicProfile(username, viewerId);
  const { loading, profile, locked } = data;
  const follows = useFollows(profile?.id, viewerId, profile?.follow_status ?? null);
  const blocks = useBlocks(viewerId);
  const page = useProfilePage({ profile, data, locked });
  const [people, setPeople] = useState<PeopleKind | null>(null);

  const viewerState = profileViewerState({
    viewerId, profileId: profile?.id, isPublic: !!profile?.is_public, status: follows.status, canFollow: follows.canFollow,
  });
  if (viewerState === 'own') return <ProfileStageB data={data} follows={follows} />;

  if (!profile) {
    return (
      <ProfilePage styles={styles}>
        <View style={styles.bar}>
          <TopIconButton label={P.back} onPress={page.onBack}><IconChevronLeft size={22} color={colors.textPrimary} /></TopIconButton>
        </View>
        {loading ? (
          <View style={styles.loading} accessible accessibilityRole="progressbar" accessibilityLabel={P.loading}>
            <Loader fill={false} />
          </View>
        ) : (
          <View style={styles.missing}>
            <Text style={styles.missingTitle} accessibilityRole="header">{P.notPublicTitle}</Text>
            <Text style={styles.missingBody}>{P.notPublicBody(String(username).replace(/^@/, ''))}</Text>
          </View>
        )}
      </ProfilePage>
    );
  }

  // Through the shared share primitive, so it is counted (profile_shared) like the current button.
  const shareProfile = () => {
    void shareLink({
      url: buildProfileShareUrl({ username: profile.username }),
      title: `${page.name} on Plot`,
      text: SHARING.profileText(page.name),
      event: EVENTS.PROFILE_SHARED,
      eventProps: { profile_id: profile.id },
    });
  };

  const canAsk = viewerState === 'follow' || viewerState === 'request';
  const asked = viewerState === 'following' || viewerState === 'requested';

  return (
    <>
      <ProfilePage styles={styles}>
        <ProfileTop
          visitor
          name={page.name}
          username={page.username}
          avatarUrl={page.avatarUrl}
          isPremium={page.isPremium}
          isSupporter={page.isSupporter}
          detail={follows.followers > 0 ? P.followerCount(follows.followers) : null}
          onDetail={() => setPeople('followers')}
          bio={page.bio}
          links={page.links}
          stats={profileStats({ watchCount: data.watchCount, followers: follows.followers, following: follows.following, locked })}
          onOpenPeople={setPeople}
          onBack={page.onBack}
          corner={viewerId ? (
            // Report and block, wherever another account's content is shown. Both
            // refreshes matter: blocking makes the profile stop loading at all.
            <UserModerationMenu
              targetId={profile.id}
              targetName={page.name}
              surface="profile"
              viewerId={viewerId}
              blocks={blocks}
              onChanged={() => { void follows.refresh(); void data.refresh(); }}
            />
          ) : null}
          actions={(
            <>
              {canAsk ? (
                <PillButton primary label={viewerState === 'request' ? P.requestToFollow : P.follow} onPress={() => { void follows.follow(); }} disabled={follows.busy}
                  icon={<Icon name="plus" size={14} color={colors.onAccentFill} />} styles={styles} />
              ) : null}
              {asked ? (
                <PillButton selected label={viewerState === 'requested' ? P.requested : P.following} onPress={() => { void follows.unfollow(); }} disabled={follows.busy} styles={styles} />
              ) : null}
              <PillButton label={P.shareProfile} onPress={shareProfile} icon={<Icon name="upload" size={14} color={colors.textPrimary} />} styles={styles} />
            </>
          )}
          styles={styles}
          colors={colors}
        />
        {locked ? (
          <View style={styles.note} accessibilityLiveRegion="polite">
            <Text style={styles.noteTitle}>{P.lockedTitle}</Text>
            <Text style={styles.noteBody}>{viewerState === 'requested' ? P.lockedPending : P.lockedFollow(page.name)}</Text>
          </View>
        ) : (
          <>
            <ProfileShelves shelves={page.shelves} favoritesLabel={page.favoritesLabel} onOpen={page.onOpen} onSeeAll={page.onSeeAll} styles={styles} colors={colors} />
            {page.shelves.length === 0 ? <Text style={styles.empty} accessibilityLiveRegion="polite">{P.empty}</Text> : null}
          </>
        )}
      </ProfilePage>
      {people ? <FollowListSheet kind={people} targetId={profile.id} viewerId={viewerId} onClose={() => setPeople(null)} /> : null}
    </>
  );
}
