/**
 * The top row of a page-sheet modal: the sheet's title on the left and one
 * action on the right (Cancel, Done, Close), over a hairline. Settings'
 * pickers and the title picker share it. A sheet whose action is not a word
 * (a close icon) passes its own `action` instead of `actionLabel`.
 */
import { ReactNode, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import { IconChevronLeft } from './icons';

export default function ModalHeader({ title, actionLabel, onAction, accent = false, action, onBack, backLabel }: {
  title: string;
  /** A back chevron before the title, for a sheet with steps (Import). */
  onBack?: () => void;
  backLabel?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Draws the action word in the accent color (the title picker's Done). */
  accent?: boolean;
  /** Replaces the word button entirely. */
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Above the default text size the title takes the whole width and the action
  // sits under it, instead of the title breaking mid-word in the space left
  // beside the action. At the default size nothing moves.
  const grown = useWindowDimensions().fontScale > 1;
  return (
    <View style={[styles.header, grown && styles.headerGrown]}>
      {onBack ? (
        <TouchableOpacity onPress={onBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={backLabel}>
          <IconChevronLeft size={22} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
      <Text style={[styles.title, grown && styles.titleGrown]} accessibilityRole="header">{title}</Text>
      {action ?? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button">
          <Text style={[styles.action, accent && styles.actionAccent]}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  headerGrown: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing.xs },
  title: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: fontSize.xl, color: colors.textPrimary },
  titleGrown: { flex: 0, alignSelf: 'stretch' },
  action: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, color: colors.textSecondary },
  actionAccent: { color: colors.accent },
});
