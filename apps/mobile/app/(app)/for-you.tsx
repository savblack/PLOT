/**
 * /(app)/for-you: Stage B's fifth tab (issue #1872). The screen is
 * components/stageB/ForYouStageB.tsx, built on @plot/core/useForYou.js like
 * web's. While STAGE_B_ENABLED is off there is no For You, so a link that
 * reaches this route goes Home.
 */
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import { STAGE_B_ENABLED } from '../../lib/stageB';
import ForYouStageB from '../../components/stageB/ForYouStageB';

export default function ForYouRoute() {
  // `?filter=new` opens on the New chip (where /(app)/new-releases sends people).
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  if (!STAGE_B_ENABLED) return <Redirect href={'/(app)' as Href} />;
  return <ForYouStageB initialFilter={filter ?? null} />;
}
