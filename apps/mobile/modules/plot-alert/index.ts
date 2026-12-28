/**
 * The system alert with the app's tint on its main button. React Native's
 * `Alert` cannot be tinted, so its main button is always system blue.
 *
 * Resolves the index of the button pressed, or null when the alert could not
 * be shown natively: any platform but iOS, or a dev build made before this
 * module was added. Callers fall back to `Alert.alert` on null.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type PlotAlertButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; preferred?: boolean };

type PlotAlertNative = { show(title: string, message: string | null, buttons: PlotAlertButton[], tint: string | null): Promise<number> };

const native = requireOptionalNativeModule<PlotAlertNative>('PlotAlert');

export async function showTintedAlert(title: string, message: string | undefined, buttons: PlotAlertButton[], tint: string): Promise<number | null> {
  if (Platform.OS !== 'ios' || !native) return null;
  try {
    return await native.show(title, message ?? null, buttons, tint);
  } catch {
    return null;
  }
}
