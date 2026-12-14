/**
 * /(app)/for-you: Stage B's fifth tab (issue #1872). The screen is
 * components/stageB/ForYouStageB.tsx, built on @plot/core/useForYou.js like
 * web's. While STAGE_B_ENABLED is off there is no For You, so a link that
 * reaches this route goes Home.
 */
import { Redirect, type Href } from 'expo-router';
import { STAGE_B_ENABLED } from '@plot/core/features.js';
import ForYouStageB from '../../components/stageB/ForYouStageB';

export default function ForYouRoute() {
  if (!STAGE_B_ENABLED) return <Redirect href={'/(app)' as Href} />;
  return <ForYouStageB />;
}
