// Launcher icons are native assets, so this mobile-only catalog mirrors the
// variants registered in app.json. No web equivalent exists.
import Constants from 'expo-constants';
import type { ImageSourcePropType } from 'react-native';

type IconOption = { name: string | null; label: string; image: ImageSourcePropType };

// Wordmark icons only, named by colour (Savannah, 29 Dec 2026). The four "mark"
// icons (the dots) are no longer offered. They stay registered in app.json and
// in assets/alternate-icons: an installed app that already uses one keeps it
// until the person picks another, and taking a registered icon out needs a new
// native build.
export const APP_ICON_OPTIONS: readonly IconOption[] = [
  { name: null, label: 'Charcoal', image: require('../assets/icon.png') },
  { name: 'WordmarkCream', label: 'Cream', image: require('../assets/alternate-icons/WordmarkCream.png') },
  { name: 'WordmarkPink', label: 'Pink', image: require('../assets/alternate-icons/WordmarkPink.png') },
  { name: 'WordmarkSage', label: 'Sage', image: require('../assets/alternate-icons/WordmarkSage.png') },
];

type IconModule = typeof import('expo-alternate-app-icons');
let nativeIcons: Promise<IconModule | null> | null = null;

async function moduleIfAvailable(): Promise<IconModule | null> {
  // Expo Go and old development builds do not contain this native module.
  if (Constants.appOwnership === 'expo') return null;
  nativeIcons ??= import('expo-alternate-app-icons').catch(() => null);
  const module = await nativeIcons;
  return module?.supportsAlternateIcons ? module : null;
}

export async function currentAppIcon(): Promise<string | null | undefined> {
  const module = await moduleIfAvailable();
  return module ? module.getAppIconName() : undefined;
}

export async function applyAppIcon(name: string | null): Promise<boolean> {
  const module = await moduleIfAvailable();
  if (!module) return false;
  await module.setAlternateAppIcon(name);
  return true;
}

