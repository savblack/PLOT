/**
 * "Describe what you want to watch" on Stage B's Home feed (Figma "Proposal /
 * Home feed · Describe it", iPhone): a glass field just above the tab bar on
 * every Home card. A tap dims the card and brings the keyboard up with the
 * field riding above it, three examples to tap, and a round go button. A
 * sentence that cannot be read keeps the keyboard up and says so above the
 * field. Once a request has matches, the field shows the request and a cross
 * that clears it.
 *
 * The screen reads the sentence and deals the matches (DescribeMatchesStageB.tsx).
 * This file only draws the field.
 */
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TONIGHT_PICKER } from '@plot/core/copy/tonightPicker.js';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { getConfig } from '@plot/core/config.js';
import { PICKER_TEXT_MAX } from '@plot/core/pickerFromText.js';
import { describeRequestsKey, parseRecentSearches, rememberSearch } from '@plot/core/useRecentSearches.js';
import { useAppData } from '../../contexts/AppDataContext';
import { Palette, alpha, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import GlassSurface from '../GlassSurface';
import Icon from '../Icon';
import { TextInput } from '../TextInput';

const D = TONIGHT_PICKER.describe;
export const DESCRIBE_BAR_H = 44;
/** How many earlier requests the sheet offers: what fits above the keyboard. */
const RECENT_SHOWN = 3;

/**
 * Keep a request that had answers, newest first, per account on this phone
 * (the same rules as Search's recent searches). Never sent anywhere.
 */
export async function rememberDescribeRequest(userId: string | null | undefined, text: string): Promise<void> {
  if (!userId || !text.trim()) return;
  try {
    const key = describeRequestsKey(userId);
    const items = rememberSearch(parseRecentSearches(await AsyncStorage.getItem(key)), text);
    await AsyncStorage.setItem(key, JSON.stringify(items));
  } catch { /* best effort: the request still ran */ }
}

export default function DescribeBar({ request, onSubmit, onClear }: {
  /** The request whose matches are showing, or null. */
  request: string | null;
  /** Resolves false when the sentence could not be read. */
  onSubmit: (text: string) => Promise<boolean>;
  onClear: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [typing, setTyping] = useState(false);
  return (
    <>
      {/* The same glass as the tab bar under it (components/GlassSurface.tsx). */}
      <GlassSurface radius={DESCRIBE_BAR_H / 2} style={styles.bar} interactive>
        <TouchableOpacity style={styles.barPress} activeOpacity={0.8} onPress={() => setTyping(true)} accessibilityRole="button"
          accessibilityLabel={request ? `${D.label}: ${request}` : D.label}>
          <Icon name="spark" size={18} color={colors.textMuted} />
          <Text style={[styles.barText, !!request && { color: colors.textPrimary }]} numberOfLines={1}>{request ?? D.label}</Text>
        </TouchableOpacity>
        {request ? (
          <TouchableOpacity onPress={onClear} hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={D.clear}>
            <Icon name="close" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </GlassSurface>
      {/* Mounted while it is up, so every opening starts with an empty field. */}
      {typing ? <DescribeSheet request={request} onSubmit={onSubmit} onClose={() => setTyping(false)} /> : null}
    </>
  );
}

/**
 * The typing sheet on its own: the screen dims, the keyboard comes up with the
 * field riding above it, and three examples to tap. Opened by the bar above,
 * and by the floating button on Home and For You (DescribeButton.tsx).
 */
export function DescribeSheet({ request, onSubmit, onClose }: {
  request: string | null;
  /** Resolves false when the sentence could not be read: the sheet stays up and says so. */
  onSubmit: (text: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const typing = true;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [missed, setMissed] = useState(false);
  // Earlier requests, read each time the sheet opens. The one showing is left out.
  const { userId } = useAppData();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    AsyncStorage.getItem(describeRequestsKey(userId)).then(raw => { if (alive) setRecent(parseRecentSearches(raw)); }).catch(() => {});
    return () => { alive = false; };
  }, [userId]);
  const earlier = recent.filter(item => item.toLowerCase() !== (request ?? '').toLowerCase()).slice(0, RECENT_SHOWN);
  const clearRecent = () => {
    setRecent([]);
    if (userId) void AsyncStorage.removeItem(describeRequestsKey(userId)).catch(() => {});
    try { getConfig().onRecentSearchesCleared?.(); } catch { /* analytics is best-effort */ }
  };
  const openRecent = (value: string) => {
    try { getConfig().onRecentSearchOpened?.(); } catch { /* analytics is best-effort */ }
    setText(value);
    void submit(value);
  };
  // With no on-screen keyboard (a hardware keyboard, or before it rises) the
  // field sits where the bar was, above the tab bar, instead of over it.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    if (!typing) return undefined;
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardUp(false));
    return () => { show.remove(); hide.remove(); setKeyboardUp(false); };
  }, [typing]);
  // FeedCard.tsx puts the bar 12pt above the tab bar.
  const clearTabBar = tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT + 12;

  const close = () => { if (!busy) onClose(); };
  const submit = async (value: string) => {
    if (busy || !value.trim()) return;
    setBusy(true);
    setMissed(false);
    const understood = await onSubmit(value);
    setBusy(false);
    if (understood) onClose(); else setMissed(true);
  };

  return (
      <Modal visible={typing} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
        <KeyboardAvoidingView style={styles.sheet} behavior="padding">
          <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={close} accessibilityRole="button" accessibilityLabel={TONIGHT_PICKER.gate.close} />
          <View style={[styles.above, { paddingBottom: keyboardUp ? Math.max(spacing.md, insets.bottom ? spacing.md : spacing.sm) : clearTabBar }]} pointerEvents="box-none">
            {missed ? (
              <View style={styles.message}>
                <Text style={styles.messageText} accessibilityLiveRegion="polite">{D.notUnderstood}</Text>
              </View>
            ) : request ? (
              <View style={styles.message}>
                <Text style={styles.messageText} numberOfLines={2}>{request}</Text>
              </View>
            ) : null}
            {earlier.length ? (
              <View style={styles.suggestions}>
                <View style={styles.recentHead}>
                  <Text style={styles.tryLabel}>{SEARCH_STAGE_B.recent}</Text>
                  <TouchableOpacity onPress={clearRecent} disabled={busy} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    accessibilityRole="button" accessibilityLabel={SEARCH_STAGE_B.clearRecentLabel}>
                    <Text style={styles.tryLabel}>{SEARCH_STAGE_B.clearRecent}</Text>
                  </TouchableOpacity>
                </View>
                {earlier.map(item => (
                  <TouchableOpacity key={item} style={styles.suggestion} activeOpacity={0.75} disabled={busy}
                    onPress={() => openRecent(item)} accessibilityRole="button">
                    <Text style={styles.suggestionText} numberOfLines={1}>{item}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : !missed && !request ? (
              <View style={styles.suggestions}>
                <Text style={styles.tryLabel}>{D.tryLabel}</Text>
                {D.suggestions.map((s: string) => (
                  <TouchableOpacity key={s} style={styles.suggestion} activeOpacity={0.75} disabled={busy}
                    onPress={() => { setText(s); void submit(s); }} accessibilityRole="button">
                    <Text style={styles.suggestionText} numberOfLines={1}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <View style={styles.field}>
              <Icon name="spark" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={(next) => { setText(next); if (missed) setMissed(false); }}
                placeholder={request ? D.refine : D.label}
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={D.label}
                maxLength={PICKER_TEXT_MAX}
                autoFocus
                autoCapitalize="sentences"
                autoCorrect
                returnKeyType="go"
                onSubmitEditing={() => { void submit(text); }}
                // The keyboard stays up when a sentence cannot be read, so it can be fixed in place.
                submitBehavior="submit"
              />
              <TouchableOpacity style={[styles.go, (busy || !text.trim()) && styles.goOff]} activeOpacity={0.8} disabled={busy || !text.trim()}
                onPress={() => { void submit(text); }} accessibilityRole="button" accessibilityLabel={busy ? D.working : D.go}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                {/* The set has no up arrow; the right arrow turned a quarter is the same glyph. */}
                <View style={{ transform: [{ rotate: '-90deg' }] }}>
                  <Icon name="arrowRight" size={16} color={colors.onAccentFill} strokeWidth={2.25} />
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  bar: {
    height: DESCRIBE_BAR_H,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: 14,
  },
  barPress: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  barText: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textMuted },

  sheet: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: alpha(colors.imageDim, 0.7) },
  above: { paddingHorizontal: spacing.lg, gap: spacing.lg },

  suggestions: { alignItems: 'flex-start', gap: spacing.sm },
  recentHead: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tryLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextSecondary },
  // Frosted, like the glass buttons on Home's artwork (HomeStageB.tsx, btnGlass).
  suggestion: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.32)',
  },
  suggestionText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextPrimary },

  message: {
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: 16, borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.32)',
  },
  messageText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextPrimary },

  field: {
    height: DESCRIBE_BAR_H, borderRadius: DESCRIBE_BAR_H / 2, backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: 14, paddingRight: spacing.sm,
  },
  input: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary },
  go: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  goOff: { opacity: 0.45 },
});
