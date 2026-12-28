/**
 * The profile tab: the last tab on the iPhone, the one with your picture
 * (Savannah, 27 Dec 2026, "option B" of the profile mock-ups).
 *
 * Your picture and name sit over a three-way switch: Library (opens first),
 * Activity (what you finished, by month) and Insights. Each view is the
 * screen the app already had, told it is `embedded` so it drops its own bar
 * and heading. While a Library shelf or list is open this header steps aside
 * and that view's own back bar takes the top of the screen.
 *
 * iPhone only: web keeps Library, History and Insights as it has them.
 */
import { useCallback, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { INSIGHTS_ENABLED } from '@plot/core/features.js';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { useAppData } from '../../contexts/AppDataContext';
import { useTheme } from '../../contexts/ThemeContext';
import { track } from '../../lib/analytics';
import { fontFamily, fontSize, radii, spacing, type Palette } from '../../lib/tokens';
import Icon from '../Icon';
import LibraryStageB from './LibraryStageB';
import HistoryStageB from './HistoryStageB';
import { InsightsEmbedded } from '../../app/(app)/insights';

const PG = LIBRARY_STAGE_B.page;
const Y = PG.you;

type YouView = 'library' | 'activity' | 'insights';
const VIEWS: YouView[] = INSIGHTS_ENABLED ? ['library', 'activity', 'insights'] : ['library', 'activity'];
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

export default function YouStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { profile, user } = useAppData();
  const [view, setView] = useState<YouView>('library');
  // A Library shelf or list is open: its own back bar has the top of the screen.
  const [subView, setSubView] = useState(false);
  const onSubView = useCallback((open: boolean) => setSubView(open), []);

  const name = profile?.display_name || profile?.first_name || profile?.username || '';
  const handle = profile?.username ? `@${profile.username}` : '';
  const initial = (profile?.first_name || profile?.username || user?.email || '?').charAt(0).toUpperCase();
  const openProfile = () => router.push('/(app)/profile' as Href);

  const pick = (next: YouView) => {
    if (next === view) return;
    setView(next);
    track(EVENTS.PROFILE_VIEW_CHANGED, { view: next });
  };

  return (
    <View style={styles.screen}>
      {subView ? null : (
        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.who}>
            <TouchableOpacity style={styles.person} activeOpacity={0.8} onPress={openProfile} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={PG.openProfile}>
              <View style={styles.avatar}>
                {profile?.avatar_url
                  ? <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
                  : <Text style={styles.avatarInitial}>{initial}</Text>}
              </View>
              <View style={styles.names}>
                {name ? <Text style={styles.name} numberOfLines={1}>{name}</Text> : null}
                {handle && handle !== `@${name}` ? <Text style={styles.handle} numberOfLines={1}>{handle}</Text> : null}
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tool} onPress={() => router.push('/(app)/settings' as Href)} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={PROFILE_STAGE_B.settings}>
              <Icon name="settings" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <View style={styles.switch} accessibilityRole="radiogroup" accessibilityLabel={Y.viewsLabel}>
            {VIEWS.map(id => {
              const on = id === view;
              return (
                <TouchableOpacity key={id} style={[styles.segment, on && styles.segmentOn]} activeOpacity={0.8} onPress={() => pick(id)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>{Y[id]}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
      <View style={styles.body}>
        {view === 'library' ? <LibraryStageB embedded onSubView={onSubView} />
          : view === 'activity' ? <HistoryStageB embedded />
          : <InsightsEmbedded />}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  avatarImage: { width: 52, height: 52 },
  avatarInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xl, color: colors.onAccentFill },
  names: { flex: 1 },
  name: { fontFamily: fontFamily.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, color: colors.textPrimary },
  handle: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  tool: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  switch: { flexDirection: 'row', padding: 3, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  segment: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  segmentOn: { backgroundColor: colors.textPrimary },
  segmentText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  segmentTextOn: { color: colors.bg },
  body: { flex: 1 },
});
