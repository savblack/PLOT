import { Stack } from 'expo-router';

/** Public profiles share a hidden tab. */
export default function ProfileStack() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
