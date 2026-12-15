// Copying text to the phone's clipboard (expo-clipboard).
//
// expo-clipboard has a native half, so it only exists in an app build made
// after it was added (2026-12-15). A build from before that date has no
// "ExpoClipboard" module, and merely importing the package there throws. So
// this file asks for the native half first and loads the package only when it
// is present. Callers get `false` when the text was not copied and fall back
// to something that works everywhere (the system share sheet).
//
// Once every installed build has the module, the check can go and this can
// become a plain import.
import { requireOptionalNativeModule } from 'expo';

/** Whether this build of the app can copy to the clipboard. */
export function canCopyText(): boolean {
  return requireOptionalNativeModule('ExpoClipboard') != null;
}

/** Copy `text`. Resolves true when it is on the clipboard, false when it is not. */
export async function copyText(text: string): Promise<boolean> {
  if (!text || !canCopyText()) return false;
  try {
    // Loaded here, not at the top, so an older build never evaluates the package.
    const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}
