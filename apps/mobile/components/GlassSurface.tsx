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
 * Since 26 Dec 2026 (Savannah: "Apple's own Liquid Glass") this is the one
 * glass in the app: the tab bar, Home's describe field, the toasts and the
 * round buttons on artwork are all drawn with it, so they change together.
 *
 * `tint` lays a pale wash of the pink accent into the glass (Home's tips). Text on it stays the theme's charcoal or cream ink, so
 * it reads in Light and Dark. No shadow: the glass is the edge.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useTheme } from '../contexts/ThemeContext';
import { palettes, stageBGlass, type Palette } from '../lib/tokens';

const LIGHT_WASH = 'rgba(255,255,255,0.7)';

export type GlassTint = 'accent' | null;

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

/**
 * The wash a tint puts in the glass, and the colour it lays on the solid
 * surface without glass: the theme's accentTint (core tokens.js, a step
 * stronger than accentDim), the same pink as web's tips.
 */
function tintColours(colors: Palette, tint: GlassTint): { wash: string; solid: string } | null {
  if (tint === 'accent') return { wash: colors.accentTint, solid: colors.accentTint };
  return null;
}

export default function GlassSurface({ tint = null, radius, style, children, accessibilityLabel, onArtwork = false, scheme, interactive = false, pointerEvents }: {
  tint?: GlassTint;
  radius: number;
  /** Padding and layout for the content. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  accessibilityLabel?: string;
  /**
   * The glass sits on a poster or backdrop, where the words on it are the
   * cream image ink in both themes: it is drawn dark whatever the theme, so
   * they read. Without glass it falls back to the dark scrim those controls had.
   */
  onArtwork?: boolean;
  /**
   * Light glass whatever the theme, for a panel whose ink is fixed charcoal
   * (the sign-in panel, which is drawn before anyone has a theme).
   */
  scheme?: 'light';
  /** The system's own press highlight (iOS 26), for glass that is a button or holds them. */
  interactive?: boolean;
  pointerEvents?: ViewStyle['pointerEvents'];
}) {
  const theme = useTheme();
  const colors = scheme === 'light' ? palettes.light : theme.colors;
  const dark = scheme === 'light' ? false : onArtwork || theme.resolved === 'dark';
  const reduce = useReduceTransparency();
  const tones = tintColours(colors, tint);
  const edge = useMemo(() => ({
    borderRadius: radius,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)',
    overflow: 'hidden' as const,
  }), [radius, dark]);

  if (reduce) {
    return (
      <View accessibilityLabel={accessibilityLabel} pointerEvents={pointerEvents} style={[{ borderRadius: radius, borderWidth: 1, borderColor: onArtwork ? 'transparent' : colors.border, backgroundColor: onArtwork ? colors.imageScrim : colors.surface, overflow: 'hidden' }, style]}>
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
        // A fixed-light panel sits on whatever is behind it (the dark poster
        // wall on sign-in), so it carries the light surface as its wash or its
        // charcoal ink would not read. White, not the cream surface: the
        // system glass deepens a tint, and cream came out gold.
        tintColor={tones?.wash ?? (scheme === 'light' ? LIGHT_WASH : undefined)}
        isInteractive={interactive}
        pointerEvents={pointerEvents}
        style={[edge, style]}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View accessibilityLabel={accessibilityLabel} pointerEvents={pointerEvents} style={[edge, style]}>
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

/** A round glass button on a poster or backdrop: back, share, more, search. */
export function GlassRoundButton({ size = 44, onPress, accessibilityLabel, children }: {
  size?: number;
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  return (
    <GlassSurface radius={size / 2} onArtwork interactive style={{ width: size, height: size }}>
      <TouchableOpacity
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        activeOpacity={0.75}
        onPress={onPress}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </TouchableOpacity>
    </GlassSurface>
  );
}
