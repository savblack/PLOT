// Smart lists as a page of their own. Stage B only: the live app keeps them
// inside Library, so with the switch off this goes there.
import { Redirect } from 'expo-router';
import { STAGE_B_ENABLED } from '@plot/core/features.js';
import SmartListStageB from '../../components/stageB/SmartListStageB';

export default function SmartListsScreen() {
  return STAGE_B_ENABLED ? <SmartListStageB /> : <Redirect href="/(app)/my-lists" />;
}
