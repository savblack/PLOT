/**
 * Decide was a screen of its own until 22 Dec 2026. The typed search on Home
 * (components/stageB/DescribeBar.tsx) replaced it, and nothing in the app
 * links here any more. The route stays so an old link (plot://tonight) opens
 * Home instead of an error.
 */
import { Redirect } from 'expo-router';

export default function Tonight() {
  return <Redirect href="/(app)" />;
}
