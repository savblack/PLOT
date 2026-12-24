/**
 * "Coming out Wed 17": what is out on one empty day of Home's Calendar card, each
 * with a Save button. Opens from a tap on an empty day in the week strip
 * (HomeShelvesStageB.tsx). The data, the shaping and the `home_calendar_day_opened`
 * event all come from @plot/core/releasesOnDate.js, the same as web's
 * apps/web/src/components/stageB/ReleasesDayDialog.jsx.
 */
import { useMemo } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useReleasesOnDate, type DayRelease } from '@plot/core/releasesOnDate.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import BottomSheet from '../BottomSheet';
import Icon from '../Icon';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import { track, type AnalyticsProps } from '../../lib/analytics';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';

const D = HOME_STAGE_B.page.week.onDay;
// The hook sends only numbers, which is what this app's track takes.
const trackDay = (event: string, props?: Record<string, unknown>) => track(event, props as AnalyticsProps);
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;

export default function ReleasesDaySheet({ day, hideKids, isSaved, onSave, onSearch, onClose }: {
  day: { key: string; label: string };
  hideKids: boolean;
  isSaved: (item: DayRelease) => boolean;
  /** Left out when the person cannot save movies and TV (free plan read-only): no Save button. */
  onSave?: (item: DayRelease) => void;
  onSearch: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const art = useUserArtwork();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { items, loading, failed, retry } = useReleasesOnDate(day.key, { hideKids, track: trackDay });
  return (
    <BottomSheet visible onClose={onClose} title={D.title(day.label)} maxHeight="80%">
      <Text style={styles.body}>{D.sub}</Text>
      {loading ? (
        <View style={styles.loading} accessibilityState={{ busy: true }} />
      ) : failed ? (
        <View style={styles.block}>
          <Text style={styles.body} accessibilityRole="alert">{D.loadError}</Text>
          <TouchableOpacity onPress={retry} accessibilityRole="button"><Text style={styles.link}>{D.retry}</Text></TouchableOpacity>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.block}>
          <Text style={styles.body}>{D.empty}</Text>
          <TouchableOpacity style={styles.primary} activeOpacity={0.85} onPress={onSearch} accessibilityRole="button">
            <Icon name="search" size={16} color={colors.onAccentFill} />
            <Text style={styles.primaryText}>{D.search}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        items.map(item => {
          const saved = isSaved(item);
          const uri = posterUrl(art.path(item.media_type, item.id, 'poster') || item.poster_path, 'w185');
          return (
            <View key={`${item.media_type}-${item.id}`} style={styles.row}>
              <View style={styles.poster}>{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}</View>
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.meta}>{KINDS[pickKind(item) as 'movie' | 'tv' | 'anime']}</Text>
              </View>
              {onSave ? (
              <TouchableOpacity
                style={[styles.save, saved && styles.saved]}
                activeOpacity={0.85}
                disabled={saved}
                onPress={() => onSave(item)}
                accessibilityRole="button"
                accessibilityLabel={saved ? D.saved : HOME_STAGE_B.save(item.title)}
                accessibilityState={{ disabled: saved }}
              >
                <Icon name={saved ? 'check' : 'plus'} size={14} color={saved ? colors.textMuted : colors.onAccentFill} strokeWidth={2.25} />
                <Text style={[styles.saveText, saved && styles.savedText]}>{saved ? D.saved : HOME_STAGE_B.page.save}</Text>
              </TouchableOpacity>
              ) : null}
            </View>
          );
        })
      )}
    </BottomSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, marginBottom: spacing.md },
  link: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.accentText },
  loading: { minHeight: 160 },
  block: { gap: spacing.md, alignItems: 'flex-start' },
  primary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.accentFill },
  primaryText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.onAccentFill },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  poster: { width: 44, aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  meta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  save: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: spacing.md, borderRadius: radii.pill, backgroundColor: colors.accentFill },
  saved: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.borderStrong },
  saveText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, color: colors.onAccentFill },
  savedText: { color: colors.textMuted },
});
