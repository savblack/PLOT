/**
 * The app's confirm, notice and choice pop-ups, shown as the system's own:
 * an iOS alert for a yes/no question or a notice (shown by modules/plot-alert
 * so its main button carries the brand color), and an iOS action sheet for
 * three or more ways forward (Savannah, 27 Dec 2026; step in
 * docs/ops/iphone-system-ui-plan.md).
 *
 *   const { confirm, notify, choose, dialog } = useDialog();
 *   ...
 *   if (await confirm({ title, message, confirmLabel, destructive: true })) remove();
 *   notify(title, message);
 *   const picked = await choose({ title, message, options: [{ label }, { label, destructive: true }] });
 *
 * `confirm` resolves true on the confirm button and false on Cancel. A
 * destructive confirm is the system's red button. `choose` resolves the index
 * picked, or null on Cancel.
 *
 * `dialog` is always null now: the system presents over whatever is on
 * screen, including another modal. It stays in the return value so the
 * callers that still render it need no change.
 */
import { useMemo, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { COMMON } from '@plot/core/copy/common.js';
import { splitAtWordmark } from '@plot/core/wordmark.js';
import { useTheme } from '../contexts/ThemeContext';
import { showTintedAlert } from '../modules/plot-alert';

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** The confirm button deletes or removes something. */
  destructive?: boolean;
  /** False when the title carries someone else's text (a username), so their
   * "plot" is left as written instead of becoming the brand. */
  wordmark?: boolean;
};

export type ChooseOptions = {
  title: string;
  message?: string;
  options: { label: string; destructive?: boolean }[];
  cancelLabel?: string;
};

/**
 * The catalog writes the brand lowercase ("Sign out of plot?") where the app
 * draws the logo. A system alert is plain text in the system font, so the
 * word is written "Plot" there, as in all other prose.
 */
function plainTitle(title: string): string {
  const parts = splitAtWordmark(title);
  if (!parts) return title;
  return `${parts.before}${parts.spaceBefore ? ' ' : ''}Plot${parts.spaceAfter ? ' ' : ''}${parts.after}`;
}

async function confirm(options: ConfirmOptions, tint: string): Promise<boolean> {
  const title = options.wordmark === false ? options.title : plainTitle(options.title);
  const picked = await showTintedAlert(title, options.message, [
    { text: options.cancelLabel ?? COMMON.cancel, style: 'cancel' },
    { text: options.confirmLabel ?? COMMON.confirm, style: options.destructive ? 'destructive' : 'default', preferred: !options.destructive },
  ], tint);
  if (picked != null) return picked === 1;
  // No native module in this build: the plain system alert, in system blue.
  return new Promise<boolean>(resolve => {
    Alert.alert(title, options.message, [
      { text: options.cancelLabel ?? COMMON.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: options.confirmLabel ?? COMMON.confirm, style: options.destructive ? 'destructive' : 'default', isPreferred: !options.destructive, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

function notify(title: string, message: string | undefined, tint: string): void {
  void showTintedAlert(plainTitle(title), message, [{ text: COMMON.done, preferred: true }], tint).then(shown => {
    if (shown == null) Alert.alert(plainTitle(title), message, [{ text: COMMON.done }]);
  });
}

function choose(options: ChooseOptions): Promise<number | null> {
  const cancel = options.cancelLabel ?? COMMON.cancel;
  return new Promise<number | null>(resolve => {
    if (Platform.OS !== 'ios') {
      Alert.alert(plainTitle(options.title), options.message, [
        ...options.options.map((option, index) => ({ text: option.label, style: option.destructive ? 'destructive' as const : 'default' as const, onPress: () => resolve(index) })),
        { text: cancel, style: 'cancel' as const, onPress: () => resolve(null) },
      ], { cancelable: true, onDismiss: () => resolve(null) });
      return;
    }
    const labels = [...options.options.map(option => option.label), cancel];
    const cancelIndex = labels.length - 1;
    ActionSheetIOS.showActionSheetWithOptions({
      title: plainTitle(options.title),
      message: options.message,
      options: labels,
      cancelButtonIndex: cancelIndex,
      destructiveButtonIndex: options.options.flatMap((option, index) => (option.destructive ? [index] : [])),
    }, index => resolve(index === cancelIndex ? null : index));
  });
}

export function useDialog(): {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  notify: (title: string, message?: string) => void;
  choose: (options: ChooseOptions) => Promise<number | null>;
  dialog: ReactNode;
} {
  // The main button is the brand color, not system blue (Savannah, 27 Dec 2026).
  const { colors } = useTheme();
  const tint = colors.accent;
  return useMemo(() => ({
    confirm: (options: ConfirmOptions) => confirm(options, tint),
    notify: (title: string, message?: string) => notify(title, message, tint),
    choose,
    dialog: null,
  }), [tint]);
}
