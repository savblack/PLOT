// Mobile host for NOTICE_EVENT. Web's NoticeToast.jsx is the other half.
// The title panel is a modal, so this mounts twice, the same way UndoToast
// does: at the root, and inside the panel. The root one steps aside while
// the panel is open.
//
// A notice with tone 'done' (lib/feedback.ts) is the "that worked" line after
// a save: a sage tick, a shorter stay. Every notice rises into place and
// fades, on glass, so it is seen without covering what was tapped.
import { useEffect, useState } from 'react';
import { Animated, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { on, NOTICE_EVENT } from '@plot/core/events.js';
import { useTheme } from '../contexts/ThemeContext';
import { useMediaPanel } from '../contexts/MediaPanelContext';
import { fontFamily, fontSize, spacing, radii } from '../lib/tokens';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../lib/tabBar';
import GlassSurface from './GlassSurface';
import Icon from './Icon';

const SHOW_MS = 4000;
const DONE_MS = 2200;

type Notice = { message: string; done: boolean; at: number };

export default function NoticeToast({ placement = 'tabs' }: { placement?: 'tabs' | 'panel' }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { state: panel } = useMediaPanel();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => on(NOTICE_EVENT, (payload: { message?: string; tone?: string } | null | undefined) => {
    if (payload?.message) setNotice({ message: payload.message, done: payload.tone === 'done', at: Date.now() });
  }), []);

  useEffect(() => {
    if (!notice) return undefined;
    shown.setValue(0);
    Animated.spring(shown, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
    const id = setTimeout(() => {
      Animated.timing(shown, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => { if (finished) setNotice(null); });
    }, notice.done ? DONE_MS : SHOW_MS);
    return () => clearTimeout(id);
  }, [notice, shown]);

  const panelOpen = !!panel.itemId;
  if (!notice) return null;
  if (placement === 'tabs' && panelOpen) return null;
  if (placement === 'panel' && !panelOpen) return null;

  const bottom = placement === 'tabs'
    ? tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT + spacing.sm
    : insets.bottom + spacing.md;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { bottom, opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
    >
      <GlassSurface radius={radii.pill} style={styles.toast}>
        {notice.done ? <Icon name="check" size={16} color={colors.accentSecondary} strokeWidth={2.4} /> : null}
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.message, { color: colors.textPrimary }]}>{notice.message}</Text>
      </GlassSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // As wide as its words need, centred: a confirmation, not a banner.
  wrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  message: {
    flexShrink: 1,
    fontFamily: fontFamily.sansMedium,
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
});
