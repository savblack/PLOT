/**
 * History: /(app)/history. History lives inside Library now (Savannah, 4 Dec
 * 2026): it is the History choice in Library's Show menu. This address is
 * still linked (older builds' deep links, the import card, a shared stat
 * link), so it hands over to that view and keeps the query it came with
 * (a stat filter, ?share=). Same redirect as web's /history.
 */
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import { LIBRARY_TAB_PARAM } from '@plot/core/navigation.js';
import { STAGE_B_ENABLED } from '@plot/core/features.js';
import HistoryStageB from '../../components/stageB/HistoryStageB';

function LiveHistoryScreen() {
  const params = useLocalSearchParams() as Record<string, string | string[] | undefined>;
  return <Redirect href={{ pathname: '/(app)/my-lists', params: { ...params, [LIBRARY_TAB_PARAM]: 'history' } } as Href} />;
}

export default function HistoryScreen() {
  return STAGE_B_ENABLED ? <HistoryStageB /> : <LiveHistoryScreen />;
}
