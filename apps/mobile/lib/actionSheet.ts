/**
 * The system action sheet (iOS `UIAlertController`, action-sheet style) as a
 * promise: resolves with the index of the option picked, or null for Cancel or
 * a tap outside. New choices on iPhone use this rather than the hand-drawn
 * `useDialog().choose` (docs/ops/iphone-system-ui-plan.md, step 6). Cancel is
 * always added last, as iOS expects.
 */
import { ActionSheetIOS } from 'react-native';
import { COMMON } from '@plot/core/copy/common.js';

// The app's own Light/Dark choice can differ from the phone's, so the sheet is
// told which one to draw. ThemeProvider keeps this current.
let sheetStyle: 'light' | 'dark' | undefined;

export function setActionSheetStyle(style: 'light' | 'dark') {
  sheetStyle = style;
}

export type ActionOption = { label: string; destructive?: boolean; disabled?: boolean };

export function chooseAction({ title, message, options }: { title?: string; message?: string; options: ActionOption[] }): Promise<number | null> {
  return new Promise(resolve => {
    const cancelButtonIndex = options.length;
    const destructiveButtonIndex = options.flatMap((option, i) => (option.destructive ? [i] : []));
    const disabledButtonIndices = options.flatMap((option, i) => (option.disabled ? [i] : []));
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: [...options.map(option => option.label), COMMON.cancel],
        cancelButtonIndex,
        destructiveButtonIndex,
        disabledButtonIndices,
        userInterfaceStyle: sheetStyle,
      },
      index => resolve(index >= 0 && index < cancelButtonIndex ? index : null),
    );
  });
}
