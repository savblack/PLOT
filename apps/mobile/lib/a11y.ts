/**
 * VoiceOver helpers for a press target that holds a smaller control (a poster
 * card with a bookmark on it, a row with a remove button). iOS cannot reach a
 * button nested inside an accessible button, so the outer target stays one
 * element and offers the inner control's action as a custom action (swipe up
 * or down to pick it), and the inner control is hidden so it is not announced
 * twice. Sighted taps are unchanged.
 */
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
