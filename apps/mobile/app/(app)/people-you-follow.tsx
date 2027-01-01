// People you follow (Settings): the actors and directors someone follows,
// as a grid of photo cards (the photo and name open their page) with Unfollow. The list and
// the store are @plot/core/usePeopleFollows.js, shared with web
// (apps/web/src/pages/PeopleYouFollow.jsx). Unfollowing works on any plan, so
// a lapsed subscription can still tidy up; following new people is Premium.
import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PERSON_ALERTS_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { followingList, useFollowedPhotos, usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { PEOPLE as P } from '@plot/core/copy/people.js';
import { COMMON } from '@plot/core/copy/common.js';
import Button from '../../components/Button';
import Waiting from '../../components/Waiting';
import { IconChevronLeft } from '../../components/icons';
import { useAppData } from '../../contexts/AppDataContext';
import { useTheme } from '../../contexts/ThemeContext';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { Palette, fontFamily, fontSize, profileUrl, radii, spacing } from '../../lib/tokens';

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };
const COLUMNS = 3;
const GAP = 12;

function PeopleYouFollowScreen() {
  const { userId, premiumExtras } = useAppData();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const art = useUserArtwork();
  const people = usePeopleFollows(userId);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);
  // Follows send alerts while Premium's extras are on (members and the 14 days).
  const lapsed = premiumExtras === false;
  // Each person's photo: the one they chose, the one saved with the follow,
  // or TMDB's, looked up once (core useFollowedPhotos).
  const list = useFollowedPhotos(followingList(people.follows))
    .map(person => ({ ...person, profilePath: art.path('person', person.id, 'profile') || person.profilePath }));
  // Three photo cards a row across the full width, like a person's credits.
  const { width } = useWindowDimensions();
  const cardW = Math.floor((width - spacing.lg * 2 - GAP * (COLUMNS - 1)) / COLUMNS);

  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/(app)/settings' as Href); };
  const unfollow = async (id: number) => {
    setBusyId(id); setFailedId(null);
    const ok = await people.unfollow(id);
    setBusyId(null);
    if (!ok) setFailedId(id);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={COMMON.back}>
          <IconChevronLeft size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{P.settings.label}</Text>
      </View>
      {lapsed ? <Text style={styles.note}>{P.followList.lapsed}</Text> : null}
      {people.loading ? (
        <Waiting />
      ) : people.failed ? (
        <View style={styles.state}>
          <Text style={styles.note}>{P.followList.loadFailed}</Text>
          <Button size="sm" label={P.followList.tryAgain} onPress={people.retry} style={styles.action} />
        </View>
      ) : list.length === 0 ? (
        <View style={styles.state}>
          <Text style={styles.emptyTitle}>{P.followList.empty}</Text>
          <Text style={styles.note}>{P.followList.emptyHint}</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {list.map(person => {
            const uri = profileUrl(person.profilePath, 'w185');
            const face = (
              <View style={[styles.photo, { width: cardW }]}>
                {uri
                  ? <Image source={{ uri }} style={styles.photoImg} resizeMode="cover" />
                  : <View style={styles.initial}><Text style={styles.initialText}>{person.name.charAt(0)}</Text></View>}
              </View>
            );
            const text = (
              <>
                <Text style={styles.name} numberOfLines={1}>{person.name}</Text>
                {person.knownFor ? <Text style={styles.known} numberOfLines={1}>{person.knownFor}</Text> : null}
              </>
            );
            return (
              <View key={person.id} style={[styles.cardCell, { width: cardW }]}>
                {TALENT_PAGES_ENABLED ? (
                  <TouchableOpacity
                    onPress={() => router.push(`/(app)/person/${person.id}` as Href)}
                    accessibilityRole="button"
                    accessibilityLabel={P.viewLabel(person.name)}
                  >
                    {face}{text}
                  </TouchableOpacity>
                ) : (
                  <View>{face}{text}</View>
                )}
                <Button
                  size="sm"
                  label={P.unfollow}
                  accessibilityLabel={P.followList.unfollowLabel(person.name)}
                  onPress={() => { void unfollow(person.id); }}
                  disabled={busyId === person.id}
                  busy={busyId === person.id}
                  style={styles.action}
                />
                {failedId === person.id ? <Text style={styles.error} accessibilityRole="alert">{P.error}</Text> : null}
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

export default function PeopleYouFollow() {
  if (!PERSON_ALERTS_ENABLED) return <Redirect href="/(app)" />;
  return <PeopleYouFollowScreen />;
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  back: { marginLeft: -4, padding: 4 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  note: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary },
  state: { gap: spacing.sm, paddingVertical: spacing.lg },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  action: { alignSelf: 'flex-start' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: spacing.lg },
  cardCell: { gap: 6 },
  photo: { aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised, marginBottom: 6 },
  photoImg: { width: '100%', height: '100%' },
  initial: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  initialText: { width: 56, height: 56, lineHeight: 56, borderRadius: 28, overflow: 'hidden', textAlign: 'center', backgroundColor: colors.surfaceSunken, fontFamily: fontFamily.display, fontSize: 24, color: colors.textMuted },
  name: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, color: colors.textPrimary },
  known: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger },
});
