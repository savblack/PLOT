import { Redirect } from 'expo-router';
import TasteOverlapScreen from '../../../../components/taste/TasteOverlapView';
import { SHOW_COMPARE } from '../../../../lib/launchFeatures';

export default function CompareWithScreen() {
  // Hidden while the flag is off (pivot cut), so an old link or deep link lands on Home.
  if (!SHOW_COMPARE) return <Redirect href="/(app)" />;
  return <TasteOverlapScreen />;
}
