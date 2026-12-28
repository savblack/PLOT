/**
 * "Describe what you want to watch" as a floating round button on Home and For
 * You (Savannah, 28 Dec 2026). It can be dragged anywhere and settles against
 * the nearer side edge, where it stays (kept on this phone). A tap opens the
 * typing sheet (DescribeBar.tsx); the answers open as cards
 * (DescribeMatchesStageB.tsx, the /describe screen).
 *
 * Only on phones whose own language model can be used, as the bar always was.
 * Custom drawing on purpose: iOS has no system control that floats and docks.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DESCRIBE_SEARCH_ENABLED } from '@plot/core/features.js';
import { TONIGHT_PICKER } from '@plot/core/copy/tonightPicker.js';
import { getLanguageModelStatus } from '../../modules/plot-language-model';
import { readStorage, writeStorage } from '../../lib/storage';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import { spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import GlassSurface from '../GlassSurface';
import Icon from '../Icon';
import { DescribeSheet } from './DescribeBar';

const D = TONIGHT_PICKER.describe;
const SIZE = 52;
const EDGE = spacing.md;
// Less movement than this is a tap, not a drag.
const TAP_SLOP = 6;
// Where the button was left, on this phone (not per account: it is about the hand, not the person).
const PLACE_KEY = 'plot.describeButton.place.v1';
// The two tabs that show it.
const SHOWN_ON = ['/', '/for-you'];

type Place = { side: 'left' | 'right'; y: number };

const OpenContext = createContext<(() => void) | null>(null);

/** Opens the typing sheet, or null on a phone that cannot run the search. */
export function useDescribeOpen(): (() => void) | null {
  return useContext(OpenContext);
}

export function DescribeButtonProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Switched off until after launch (core features.js).
    if (!DESCRIBE_SEARCH_ENABLED) return undefined;
    let alive = true;
    getLanguageModelStatus().then(status => { if (alive) setReady(status === 'available'); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [typing, setTyping] = useState(false);
  const open = useCallback(() => setTyping(true), []);
  const ask = useCallback(async (text: string) => {
    // The cards read the sentence and say so if it cannot be read.
    router.push({ pathname: '/(app)/describe', params: { q: text.trim(), n: String(Date.now()) } });
    return true;
  }, [router]);
  return (
    <OpenContext.Provider value={ready ? open : null}>
      {children}
      {ready && SHOWN_ON.includes(pathname) ? <FloatingButton onPress={open} /> : null}
      {typing ? <DescribeSheet request={null} onSubmit={ask} onClose={() => setTyping(false)} /> : null}
    </OpenContext.Provider>
  );
}

function FloatingButton({ onPress }: { onPress: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  // Kept clear of the header buttons above and the tab bar below.
  const minY = insets.top + 64;
  const maxY = height - (tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT + spacing.md) - SIZE;
  const bounds = useMemo(() => ({
    x: (side: Place['side']) => (side === 'left' ? EDGE : width - SIZE - EDGE),
    y: (y: number) => Math.min(maxY, Math.max(minY, y)),
  }), [width, minY, maxY]);

  const [pos] = useState(() => new Animated.ValueXY({ x: width - SIZE - EDGE, y: Math.round(height * 0.42) }));
  // Where it is docked now; a drag starts from here.
  const docked = useRef({ x: width - SIZE - EDGE, y: Math.round(height * 0.42) });
  useEffect(() => {
    let alive = true;
    void readStorage(PLACE_KEY).then(raw => {
      if (!alive || !raw) return;
      try {
        const saved = JSON.parse(raw) as Partial<Place>;
        if ((saved.side !== 'left' && saved.side !== 'right') || typeof saved.y !== 'number') return;
        docked.current = { x: bounds.x(saved.side), y: bounds.y(saved.y) };
        pos.setValue(docked.current);
      } catch { /* an unreadable place is the default place */ }
    });
    return () => { alive = false; };
  }, [bounds, pos]);

  const live = useRef({ bounds, onPress, width });
  useEffect(() => { live.current = { bounds, onPress, width }; });
  // Made once, after the first draw: its handlers read the refs above when a finger moves.
  const [pan, setPan] = useState<ReturnType<typeof PanResponder.create> | null>(null);
  useEffect(() => {
    const settle = () => { Animated.spring(pos, { toValue: docked.current, useNativeDriver: false, bounciness: 6 }).start(); };
    setPan(PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { pos.stopAnimation(); },
      onPanResponderMove: (_event, g) => { pos.setValue({ x: docked.current.x + g.dx, y: docked.current.y + g.dy }); },
      onPanResponderRelease: (_event, g) => {
        const now = live.current;
        if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
          pos.setValue(docked.current);
          now.onPress();
          return;
        }
        // Settles against whichever side edge its middle is nearer.
        const side: Place['side'] = docked.current.x + g.dx + SIZE / 2 < now.width / 2 ? 'left' : 'right';
        docked.current = { x: now.bounds.x(side), y: now.bounds.y(docked.current.y + g.dy) };
        settle();
        void writeStorage(PLACE_KEY, JSON.stringify({ side, y: docked.current.y } satisfies Place));
      },
      onPanResponderTerminate: settle,
    }));
  }, [pos]);

  return (
    <Animated.View
      style={[styles.button, { transform: pos.getTranslateTransform() }]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={D.label}
      onAccessibilityTap={onPress}
      {...pan?.panHandlers}
    >
      <GlassSurface radius={SIZE / 2} style={styles.glass} interactive>
        <Icon name="spark" size={22} color={colors.textPrimary} />
      </GlassSurface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE },
  glass: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
});
