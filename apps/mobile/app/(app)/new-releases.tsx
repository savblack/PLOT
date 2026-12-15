import { Redirect } from 'expo-router';
import { NEW_RELEASES_PAGE_ENABLED } from '@plot/core/features.js';
import { NewReleasesScreen } from './index';

/** Hidden while NEW_RELEASES_PAGE_ENABLED is off (@plot/core/features.js): a link here goes Home. */
export default function NewReleasesRoute() {
  if (!NEW_RELEASES_PAGE_ENABLED) return <Redirect href="/(app)" />;
  return <NewReleasesScreen />;
}
