/**
 * VoiceOver helpers for a press target that holds a smaller control (a poster
 * card with a bookmark on it, a row with a remove button). iOS cannot reach a
 * button nested inside an accessible button, so the outer target stays one
 * element and offers the inner control's action as a custom action (swipe up
 * or down to pick it), and the inner control is hidden so it is not announced
 * twice. Sighted taps are unchanged.
 */
import { useWindowDimensions } from 'react-native';
import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native';

/** Spread on the nested control whose action the parent already offers. */
export const HIDDEN_FROM_SCREEN_READER = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

type NestedAction = { name: string; label: string; onAction: () => void };

/**
 * `accessibilityActions` and `onAccessibilityAction` for the outer target.
 * Falsy entries are skipped, so a control that is not shown can pass `false`.
 */
export function nestedActions(actions: (NestedAction | false | null | undefined)[]): {
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
} {
  const list = actions.filter((a): a is NestedAction => !!a);
  if (!list.length) return {};
  return {
    accessibilityActions: list.map(({ name, label }) => ({ name, label })),
    onAccessibilityAction: (event) => {
      list.find(a => a.name === event.nativeEvent.actionName)?.onAction();
    },
  };
}

/**
 * `maxFontSizeMultiplier` for a display heading (the title page's hero title,
 * the Home greeting). iOS grows its own Large Title far less than body text:
 * 34pt becomes 60pt at the largest accessibility size, while 17pt body text
 * becomes 53pt. React Native scales every size by one factor (up to 3.571 at
 * the largest size), which turns a 32pt heading into about 114pt and breaks a
 * single word across lines ("Severa / nce"). Capping at Large Title's own
 * ratio keeps the heading growing the way the system's does. Body text is
 * never capped.
 */
export const DISPLAY_MAX_FONT_SCALE = 60 / 34;

/**
 * True at the accessibility text sizes (Larger Accessibility Sizes in iOS
 * Settings). React Native's factor is 1.353 at the largest standard size and
 * 1.786 at the first accessibility size, so 1.5 splits them. That is where
 * iOS itself moves a row's trailing detail under its label, so a row does the
 * same instead of squeezing its label to a letter a line.
 */
export function useAccessibilityTextSize(): boolean {
  return useWindowDimensions().fontScale >= 1.5;
}
