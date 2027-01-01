/**
 * What a screen, sheet or section shows while its content is on the way:
 * nothing. Plot draws no loading screens (Savannah, 1 Jan 2027): no wordmark
 * loader, no spinner and no grey placeholder shapes. The content appears when
 * it is ready. Web's twin is apps/web/src/components/Waiting.jsx.
 *
 *   Waiting  holds the space the content will take, so the screen does not
 *            jump when it arrives, and tells VoiceOver something is loading.
 *            By default it takes the space it is given; `fill={false}` is the
 *            smaller block for inside a list or a card.
 *   Spinner  the small spinner for a control that is working on what was just
 *            pressed (an episode tick, a running import), where without it a
 *            press would look like it did nothing. Never for content that is
 *            loading. The muted text color unless told otherwise.
 */
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { COMMON } from '@plot/core/copy/common.js';
import { useTheme } from '../contexts/ThemeContext';

export default function Waiting({ fill = true, style, label = COMMON.loading }: {
  /** Take all the space offered. False is a compact block. */
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  /** What VoiceOver says. */
  label?: string;
}) {
  return <View style={[fill ? styles.fill : styles.compact, style]} accessible accessibilityRole="progressbar" accessibilityLabel={label} />;
}

export function Spinner({ style, color }: { style?: StyleProp<ViewStyle>; /** Over artwork, where the muted text color would not show. */ color?: string }) {
  const { colors } = useTheme();
  return <ActivityIndicator size="small" color={color ?? colors.textMuted} style={style} accessibilityLabel={COMMON.loading} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 120 },
  compact: { height: 88, alignSelf: 'stretch' },
});
