import { Redirect, Stack } from 'expo-router';
import { SHOW_WATCH_TOGETHER } from '../../../lib/launchFeatures';

export default function TogetherLayout() {
  // Hidden while the flag is off (pivot cut), so an old link or deep link lands on Home.
  if (!SHOW_WATCH_TOGETHER) return <Redirect href="/(app)" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
