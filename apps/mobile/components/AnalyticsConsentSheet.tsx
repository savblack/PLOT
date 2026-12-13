/**
 * The analytics question, on first open, for people whose iPhone is set to a
 * time zone in the EU, the EEA, the UK or Switzerland. Analytics is off until
 * they press Allow. Everyone else never sees this; their switch is in
 * Settings.
 *
 * Web's counterpart is apps/web/src/components/AnalyticsConsent.jsx: the same
 * card, with "visit" and "pages" where this says "app" and "screens".
 *
 * A card pinned to the bottom over a dimmed screen. The two buttons share one
 * style on purpose, so neither answer is the easier one. Tapping outside
 * closes it for now without answering: analytics stays off and the question
 * comes back on the next launch.
 *
 * No analytics event is sent for either answer. Someone who has just said no
 * is not counted for saying so.
 */
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ANALYTICS_CONSENT } from '@plot/core/copy/analyticsConsent.js';
import { COMMON } from '@plot/core/copy/common.js';
import { emit, NOTICE_EVENT } from '@plot/core/events.js';
import AppModal from './AppModal';
import { SHEET_DIM } from './BottomSheet';
import { useTheme } from '../contexts/ThemeContext';
import { setAnalyticsChoice, useAnalyticsChoice, type AnalyticsChoice } from '../lib/analyticsConsent';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';

// The full list of what is collected, and the same question's web switch.
const WHAT_WE_COLLECT_URL = 'https://theplot.tv/privacy#analytics';

export default function AnalyticsConsentSheet() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { needsPrompt } = useAnalyticsChoice();
  const [dismissed, setDismissed] = useState(false);

  const answer = (choice: AnalyticsChoice) => {
    void setAnalyticsChoice(choice);
    emit(NOTICE_EVENT, { message: choice === 'allowed' ? ANALYTICS_CONSENT.allowed : ANALYTICS_CONSENT.declined });
  };
  const notNow = () => setDismissed(true);

  return (
    <AppModal visible={needsPrompt && !dismissed} transparent animationType="fade" onRequestClose={notNow} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={notNow} accessibilityRole="button" accessibilityLabel={COMMON.close} />
        <View style={[styles.card, { marginBottom: insets.bottom + spacing.lg }]} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{ANALYTICS_CONSENT.appTitle}</Text>
          <Text style={styles.body}>{ANALYTICS_CONSENT.appBodyWhy} {ANALYTICS_CONSENT.bodyOff}</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.button} onPress={() => answer('allowed')} activeOpacity={0.7} accessibilityRole="button">
              <Text style={styles.buttonLabel}>{ANALYTICS_CONSENT.allow}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.button} onPress={() => answer('declined')} activeOpacity={0.7} accessibilityRole="button">
              <Text style={styles.buttonLabel}>{ANALYTICS_CONSENT.decline}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { void Linking.openURL(WHAT_WE_COLLECT_URL).catch(() => { /* no browser: nothing to open */ }); }}
              hitSlop={{ top: 12, bottom: 12, left: 4, right: 12 }}
              accessibilityRole="link"
            >
              <Text style={styles.link}>{ANALYTICS_CONSENT.whatWeCollect}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </AppModal>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    dim: { backgroundColor: SHEET_DIM },
    card: {
      marginHorizontal: spacing.lg,
      paddingTop: 20,
      paddingHorizontal: 22,
      paddingBottom: 18,
      gap: 14,
      borderRadius: 20,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surfaceRaised,
    },
    title: { fontFamily: fontFamily.sansBold, fontSize: 16, lineHeight: 21, color: colors.textPrimary },
    body: { fontFamily: fontFamily.sans, fontSize: 14, lineHeight: 18, color: colors.textSecondary },
    actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
    // One style for both answers: same size, same weight.
    button: {
      height: 40,
      paddingHorizontal: 18,
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: colors.textPrimary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonLabel: { fontFamily: fontFamily.sansBold, fontSize: 14, color: colors.textPrimary },
    link: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textSecondary, textDecorationLine: 'underline' },
  });
}
