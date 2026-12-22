/**
 * A card made of Apple glass (Savannah, 23 Dec 2026: Home's tips and the "Get
 * set up" box are fully glass on iPhone).
 *
 * Three steps down, so it always reads:
 *   1. iOS 26 and later: the system's Liquid Glass (expo-glass-effect's
 *      GlassView, the module expo-router's native stack already links, so
 *      it adds nothing to the build).
 *   2. Earlier iOS: the system blur material (expo-blur), the same one the
 *      floating tab bar uses (app/(app)/_layout.tsx).
 *   3. Reduce Transparency on: a solid surface on a hairline, no glass.
 *
 * `tint` lays a pale wash of a role colour into the glass (a tip: the pink
 * accent or the sage). Text on it stays the theme's charcoal or cream ink, so
 * it reads in Light and Dark. No shadow: the glass is the edge.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useTheme } from '../contexts/ThemeContext';
import { alpha, stageBGlass, type Palette } from '../lib/tokens';

export type GlassTint = 'accent' | 'sage' | null;

/** Reduce Transparency, kept current while the screen is up. */
export function useReduceTransparency(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (alive) setOn(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => { alive = false; sub.remove(); };
  }, []);
  return on;
}

let liquid: boolean | null = null;
/** Whether the system Liquid Glass can be drawn. False if the check itself fails. */
function liquidGlass(): boolean {
  if (liquid === null) {
    try { liquid = Platform.OS === 'ios' && isLiquidGlassAvailable(); } catch { liquid = false; }
  }
  return liquid;
}

/** The wash a tint puts in the glass, and the solid colour it becomes without glass. */
function tintColours(colors: Palette, tint: GlassTint, dark: boolean): { wash: string; solid: string } | null {
  if (tint === 'accent') return { wash: alpha(colors.accentFill, dark ? 0.16 : 0.22), solid: colors.accentDim };
  if (tint === 'sage') return { wash: alpha(colors.accentSecondaryFill, dark ? 0.16 : 0.4), solid: colors.accentSecondaryDim };
  return null;
}

export default function GlassSurface({ tint = null, radius, style, children, accessibilityLabel }: {
  tint?: GlassTint;
  radius: number;
  /** Padding and layout for the content. */
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  accessibilityLabel?: string;
}) {
  const { colors, resolved } = useTheme();
  const dark = resolved === 'dark';
  const reduce = useReduceTransparency();
  const tones = tintColours(colors, tint, dark);
  const edge = useMemo(() => ({
    borderRadius: radius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)',
    overflow: 'hidden' as const,
  }), [radius, dark]);

  if (reduce) {
    return (
      <View accessibilityLabel={accessibilityLabel} style={[{ borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }, style]}>
        {tones ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tones.solid }]} /> : null}
        {children}
      </View>
    );
  }

  if (liquidGlass()) {
    return (
      <GlassView
        accessibilityLabel={accessibilityLabel}
        glassEffectStyle="regular"
        colorScheme={dark ? 'dark' : 'light'}
        tintColor={tones?.wash}
        style={[edge, style]}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View accessibilityLabel={accessibilityLabel} style={[edge, style]}>
      <BlurView
        intensity={55}
        tint={dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: stageBGlass(colors, dark) }]} />
      {tones ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tones.wash }]} /> : null}
      {children}
    </View>
  );
}
