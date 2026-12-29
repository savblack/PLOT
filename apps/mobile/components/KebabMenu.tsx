/**
 * "···" trigger + dropdown panel — the RN counterpart of web's
 * apps/web/src/components/KebabMenu.jsx.
 *
 * Replaces the Alert.alert action sheets mobile used for row menus. Those
 * worked, but an OS alert can't match the app's styling, reads its title as a
 * question rather than a menu, and puts destructive actions behind a different
 * interaction model than web's. This is the same affordance on both platforms.
 *
 * The full-screen dismiss catcher sits behind the panel, mirroring web's
 * click-catcher: tapping anywhere else closes the menu without also triggering
 * whatever is underneath.
 */
import { useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import AppModal from './AppModal';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing, radii } from '../lib/tokens';

export interface KebabMenuItem {
  label: string;
  onPress?: () => void;
  danger?: boolean;
  /** Set on items that are one choice from a set (a list's visibility). */
  checked?: boolean;
  /** Non-interactive row shown as muted text. */
  disabled?: boolean;
}

export default function KebabMenu({
  items, accessibilityLabel = 'Open menu',
}: {
  items: KebabMenuItem[];
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  // The chosen item's action, held until the menu has finished closing. On iOS
  // an alert or sheet presented while this modal is still on screen is
  // presented from it and goes away with it: Block's confirmation never
  // appeared, and the menu would not open again afterwards.
  const pending = useRef<(() => void) | null>(null);
  const runPending = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };
  const choose = (item: KebabMenuItem) => {
    if (Platform.OS !== 'ios') { setOpen(false); item.onPress?.(); return; }
    pending.current = item.onPress ?? null;
    setOpen(false);
  };

  if (!items.length) return null;

  return (
    <>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => setOpen(true)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.triggerText}>···</Text>
      </TouchableOpacity>

      <AppModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} onDismiss={runPending}>
        {/* Dismiss catcher — mirrors web's full-screen click-catcher. */}
        {/* Not one VoiceOver element: as a single element it would swallow the
            menu items inside it. The two-finger scrub closes the menu instead. */}
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setOpen(false)} accessible={false}>
          <View style={styles.panel} accessibilityViewIsModal onAccessibilityEscape={() => setOpen(false)}>
            {items.map(item => item.disabled ? (
              <View key={item.label} style={styles.item}>
                <Text style={[styles.itemText, styles.itemTextDisabled]}>{item.label}</Text>
              </View>
            ) : (
              <TouchableOpacity
                key={item.label}
                style={styles.item}
                onPress={() => choose(item)}
                activeOpacity={0.7}
                accessibilityRole={item.checked === undefined ? 'button' : 'radio'}
                accessibilityState={item.checked === undefined ? undefined : { checked: item.checked }}
              >
                <Text style={[styles.itemText, item.danger && styles.itemTextDanger]}>
                  {item.label}{item.checked ? <Text style={styles.itemCheck}>  ✓</Text> : null}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </AppModal>
    </>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  trigger: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  triggerText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textMuted, letterSpacing: 1 },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  panel: {
    minWidth: 200,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    overflow: 'hidden',
  },
  item: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  itemText: { fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary },
  itemTextDanger: { color: colors.danger },
  itemTextDisabled: { color: colors.textMuted, fontSize: fontSize.sm },
  itemCheck: { color: colors.accent },
});
