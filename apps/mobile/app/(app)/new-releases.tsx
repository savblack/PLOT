import { Redirect, type Href } from 'expo-router';

/**
 * New Releases became For You's New chip on 24 Dec 2026 (@plot/core/forYou.js
 * buildForYouNewCards). An old link or bookmark here opens For You with New on.
 */
export default function NewReleasesRoute() {
  return <Redirect href={'/(app)/for-you?filter=new' as Href} />;
}
