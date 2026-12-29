/**
 * For You's trailer player, kept alive above the tabs.
 *
 * iOS puts a web view to sleep while its screen is not the one showing, so a
 * player that lives inside the For You screen cannot get a trailer ready
 * before the tab is opened. This one sits in the tab layout, always in the
 * window, and is laid over the trailer slot on the For You card when there is
 * a trailer to show (Savannah, 28 Dec 2026). The rest of the time it is
 * tucked behind the tab screens.
 *
 * For You's card owns the slot: it says where the frame is, which video to
 * play or get ready, and when to show it (`useTrailerSlot`).
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radii, spacing } from '../../lib/tokens';
import { TrailerDeck } from '../TrailerPlayer';

export type TrailerFrame = { x: number; y: number; width: number; height: number };

export type TrailerSlot = {
  /** Where the trailer sits, in window coordinates. Null until the card has been laid out on screen. */
  frame: TrailerFrame | null;
  /** The video to play now, or null. */
  videoKey: string | null;
  /** A video to get ready while nothing plays. */
  primeKey: string | null;
  /** The video is playing and its slot is on screen. */
  show: boolean;
  onPlaying: (key: string) => void;
  onFailed: (key: string) => void;
};

const SlotContext = createContext<((slot: TrailerSlot | null) => void) | null>(null);

const FADE_MS = 350;

/** Hands the slot to the player above the tabs. Null when there is none (the caller draws nothing). */
export function useTrailerSlot(): ((slot: TrailerSlot | null) => void) | null {
  return useContext(SlotContext);
}

export function TrailerHostProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [slot, setSlot] = useState<TrailerSlot | null>(null);
  if (!enabled) return <>{children}</>;
  return (
    <SlotContext.Provider value={setSlot}>
      {children}
      <TrailerHost slot={slot} />
    </SlotContext.Provider>
  );
}

function TrailerHost({ slot }: { slot: TrailerSlot | null }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [shown] = useState(() => new Animated.Value(0));
  // The last place the card asked for, kept while the tab is away.
  const [lastFrame, setLastFrame] = useState<TrailerFrame | null>(null);
  if (slot?.frame && slot.frame !== lastFrame) setLastFrame(slot.frame);
  const live = useRef(slot);
  useEffect(() => { live.current = slot; }, [slot]);

  const show = !!slot?.show;
  useEffect(() => {
    Animated.timing(shown, { toValue: show ? 1 : 0, duration: show ? FADE_MS : 0, useNativeDriver: true }).start();
  }, [show, shown]);

  // Before the card has been on screen: roughly where its slot will be.
  const w = width - spacing.lg * 2;
  const frame = lastFrame ?? { x: spacing.lg, y: insets.top + 100, width: w, height: (w * 9) / 16 };
  return (
    <Animated.View
      pointerEvents={show ? 'auto' : 'none'}
      accessibilityElementsHidden={!show}
      importantForAccessibility={show ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.frame,
        { left: frame.x, top: frame.y, width: frame.width, height: frame.height },
        // While it waits it sits behind the tab screens: still on screen as far
        // as iOS can tell, so the player keeps running, but covered. (At 1%
        // opacity above Home it showed through the glass cards as a ghost, and
        // parked off the side of the screen it went back to sleep.)
        { zIndex: show ? 1 : -1, opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [0.01, 1] }) },
      ]}
    >
      <TrailerDeck
        videoKey={slot?.videoKey ?? null}
        primeKey={slot?.primeKey ?? null}
        onPlaying={key => live.current?.onPlaying(key)}
        onFailed={key => live.current?.onFailed(key)}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', borderRadius: radii.md, overflow: 'hidden', backgroundColor: '#000' },
});
