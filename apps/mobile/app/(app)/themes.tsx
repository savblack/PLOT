import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { CUSTOM_LOOKS_ENABLED } from '@plot/core/features.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { THEME_FAMILIES, familySwatch, isPremiumFamily, type ThemeFamily } from '@plot/core/themes.js';
import UpgradeSheet from '../../components/UpgradeSheet';
import BackBar from '../../components/BackBar';
import { TextLink } from '../../components/Button';
import { useAppData } from '../../contexts/AppDataContext';
import { noteAppHintDone } from '../../lib/appHints';
import { useTheme } from '../../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import PremiumMark from '../../components/PremiumMark';

const A = SETTINGS_VIEW.appearance;

function ThemesScreenBody() {
  const { colors, family, setFamily } = useTheme();
  const { premiumLooks, userId } = useAppData();
  // Opening Themes, from anywhere, puts Home's "Make Plot yours" hint away on
  // this phone (core appHints.js).
  useEffect(() => { noteAppHintDone(userId, 'make-plot-yours'); }, [userId]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Members and every account's first 14 days, and before 1 Jan 2027 by the
  // rule themes already followed (core premiumLooksOn).
  const premium = premiumLooks === true;
  const [locked, setLocked] = useState<string | null>(null);

  const pick = (id: ThemeFamily) => {
    if (!setFamily(id)) setLocked(id);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* The chevron and title every pushed screen has (BackBar), not a
          "‹ Settings" text link, until the real navigation stack lands
          (docs/ops/iphone-system-ui-plan.md, step 4). */}
      <BackBar />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CLEARANCE, paddingHorizontal: spacing.xl, gap: spacing.lg }}>
        <Text style={styles.title} accessibilityRole="header">{A.gallery.title}</Text>
        <Text style={styles.intro}>{premium ? A.themesHint : A.gallery.lockedNote}</Text>
        {THEME_FAMILIES.map(id => {
          const swatch = familySwatch(id);
          const name = A.families[id as keyof typeof A.families];
          const current = family === id;
          const lockedFamily = isPremiumFamily(id) && !premium;
          return (
            <View key={id} style={styles.card}>
              <View style={styles.halves}>
                {(['light', 'dark'] as const).map(mode => (
                  <View key={mode} style={[styles.half, { backgroundColor: swatch[mode].bg }]}>
                    <View style={[styles.bar, { backgroundColor: swatch[mode].fill }]} />
                    <Text style={{ color: swatch[mode].text, fontFamily: fontFamily.sansBold, fontSize: fontSize.sm }}>{name}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.foot}>
                {current ? <Text style={styles.meta}>{A.gallery.inUse}</Text> : isPremiumFamily(id) ? <PremiumMark /> : <Text style={styles.meta}>{A.gallery.free}</Text>}
                {current ? null : (
                  <TextLink tone="accent" label={A.gallery.applyLabel(name)} accessibilityLabel={lockedFamily ? A.lockedTheme(name) : A.gallery.applyLabel(name)} onPress={() => pick(id)} />
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
      <UpgradeSheet
        visible={!!locked}
        reason="themes"
        family={locked ?? undefined}
        onClose={() => setLocked(null)}
        onCompare={() => router.push('/(app)/settings?section=billing&premium=1')}
      />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fontFamily.display, fontSize: fontSize.xxl, letterSpacing: -0.6, color: colors.textPrimary },
  intro: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary },
  card: { gap: spacing.sm },
  halves: { flexDirection: 'row', borderRadius: radii.md, overflow: 'hidden' },
  half: { flex: 1, gap: spacing.sm, padding: spacing.lg },
  bar: { height: 8, borderRadius: 4 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  meta: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted },
});

/** Hidden while CUSTOM_LOOKS_ENABLED is off (@plot/core/features.js): a link here goes Home. */
export default function ThemesScreen() {
  if (!CUSTOM_LOOKS_ENABLED) return <Redirect href="/(app)" />;
  return <ThemesScreenBody />;
}
