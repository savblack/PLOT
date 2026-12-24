// People you follow (Settings): the actors and directors someone follows,
// each with a photo and name that open their page, and Unfollow. The list and
// the store are @plot/core/usePeopleFollows.js, shared with web
// (apps/web/src/pages/PeopleYouFollow.jsx). Unfollowing works on any plan, so
// a lapsed subscription can still tidy up; following new people is Premium.
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PERSON_ALERTS_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { followingList, usePeopleFollows } from '@plot/core/usePeopleFollows.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { PEOPLE as P } from '@plot/core/copy/people.js';
import { COMMON } from '@plot/core/copy/common.js';
import Button from '../../components/Button';
import Loader from '../../components/Loader';
import { IconChevronLeft } from '../../components/icons';
import { PersonFace } from '../../components/people/FollowControls';
import { useAppData } from '../../contexts/AppDataContext';
import { useTheme } from '../../contexts/ThemeContext';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';

const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

function PeopleYouFollowScreen() {
  const { userId, profile } = useAppData();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const art = useUserArtwork();
  const people = usePeopleFollows(userId);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);
  const lapsed = profile ? !isPremiumProfile(profile) : false;
  const list = followingList(people.follows);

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
        <Loader />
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
        <View style={styles.card}>
          {list.map((person, i) => {
            const face = <PersonFace name={person.name} path={art.path('person', person.id, 'profile') || person.profilePath} size={44} />;
            const text = (
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>{person.name}</Text>
                {person.knownFor ? <Text style={styles.known} numberOfLines={1}>{person.knownFor}</Text> : null}
              </View>
            );
            return (
              <View key={person.id} style={[styles.row, i > 0 && styles.rowRule]}>
                {TALENT_PAGES_ENABLED ? (
                  <TouchableOpacity
                    style={styles.open}
                    onPress={() => router.push(`/(app)/person/${person.id}` as Href)}
                    accessibilityRole="button"
                    accessibilityLabel={P.viewLabel(person.name)}
                  >
                    {face}{text}
                  </TouchableOpacity>
                ) : (
                  <View style={styles.open}>{face}{text}</View>
                )}
                <View style={styles.end}>
                  <Button
                    size="sm"
                    label={P.unfollow}
                    accessibilityLabel={P.followList.unfollowLabel(person.name)}
                    onPress={() => { void unfollow(person.id); }}
                    disabled={busyId === person.id}
                    busy={busyId === person.id}
                  />
                  {failedId === person.id ? <Text style={styles.error} accessibilityRole="alert">{P.error}</Text> : null}
                </View>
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
  card: { paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, minWidth: 0 },
  name: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  known: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  end: { alignItems: 'flex-end', gap: 4 },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.danger, maxWidth: 160, textAlign: 'right' },
});
