/**
 * The app's buttons. One pill shape and the five variants of the shared
 * button system (@plot/core/buttonVariants.js; rules in
 * docs/design/shared-design-system.md, "Buttons"). Web draws the same five
 * with its .btn family.
 *
 *   primary    pink fill, charcoal label. The one action a screen or sheet
 *              is for. At most one.
 *   secondary  the deeper cream. Everything else.
 *   outline    a 1px line and no fill, only for on/off actions that sit in a
 *              row (Follow, alerts, a source to import from).
 *   text       no fill, no line: Cancel, Not now, a second choice.
 *   danger     the deeper cream with a danger label (remove, delete, leave).
 *
 * A pink-filled Pressable anywhere else fails `pnpm run buttons:check`.
 *
 * Sized to its label, never full width. `flex` is only for the row of two
 * at the foot of a sheet, where the pair shares the row in equal widths.
 * `TextLink` is the text variant set inline, beside or under a button or in
 * a row (Not now, Cancel, Compare plans), with a hit area instead of a pill.
 */
import { useMemo, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, radii, spacing } from '../lib/tokens';
import type { ButtonVariant } from '@plot/core/buttonVariants.js';

export type { ButtonVariant };
export type ButtonSize = 'md' | 'sm';

export const BUTTON_H = { md: 44, sm: 36 } as const;

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  /** Shows a spinner in place of the label and ignores presses. */
  busy?: boolean;
  /** Share a sheet's action row in equal widths. Sheets only. */
  flex?: boolean;
  /** A small glyph before the label. */
  icon?: ReactNode;
  /** For an on/off button (Follow, alerts): read out as selected when on. */
  selected?: boolean;
  accessibilityLabel?: string;
  /** Outer spacing only (margins, alignSelf). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export default function Button({ label, onPress, variant = 'secondary', size = 'md', disabled = false, busy = false, flex = false, icon, selected, accessibilityLabel, style, testID }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const off = disabled || busy;
  const ink = variant === 'primary' ? colors.onAccentFill : variant === 'danger' ? colors.danger : variant === 'text' ? colors.textSecondary : colors.textPrimary;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={off}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy, selected }}
      testID={testID}
      style={[styles.base, styles[size], styles[variant], flex ? styles.flex : styles.hug, disabled && styles.off, style]}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : (
        <View style={styles.inner}>
          {icon}
          <Text style={[styles.label, { color: ink }]} numberOfLines={1}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export function TextLink({ label, onPress, quiet = false, tone, disabled = false, accessibilityRole = 'button', accessibilityLabel, style }: {
  label: string;
  onPress: () => void;
  /** Muted instead of primary text: the "Not now" beside a real action. */
  quiet?: boolean;
  /** `accent` for an in-row action (Edit, View profile); `danger` for
   *  Sign out or Remove. Leave unset beside a button. */
  tone?: 'accent' | 'danger';
  accessibilityLabel?: string;
  disabled?: boolean;
  accessibilityRole?: 'button' | 'link';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel ?? label} hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }} style={[styles.link, disabled && styles.off, style]}>
      <Text style={[styles.linkText, quiet && styles.linkQuiet, tone === 'accent' && styles.linkAccent, tone === 'danger' && styles.linkDanger]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  md: { minHeight: BUTTON_H.md, paddingHorizontal: spacing.xl },
  sm: { minHeight: BUTTON_H.sm, paddingHorizontal: spacing.lg },
  hug: { alignSelf: 'flex-start' },
  flex: { flex: 1 },
  primary: { backgroundColor: colors.accentFill },
  secondary: { backgroundColor: colors.surfaceSunken },
  outline: { borderWidth: 1, borderColor: colors.borderStrong },
  text: {},
  danger: { backgroundColor: colors.surfaceSunken },
  off: { opacity: 0.45 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  label: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm },
  link: { minHeight: 32, justifyContent: 'center' },
  linkText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary },
  linkQuiet: { color: colors.textMuted },
  linkAccent: { color: colors.accentText },
  linkDanger: { color: colors.danger },
});
