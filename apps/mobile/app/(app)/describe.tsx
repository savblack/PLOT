import { Redirect, useLocalSearchParams } from 'expo-router';
import { DESCRIBE_SEARCH_ENABLED } from '@plot/core/features.js';
import DescribeMatchesStageB from '../../components/stageB/DescribeMatchesStageB';

// The answers to a sentence typed on the floating Describe button (Home and For You).
export default function DescribeScreen() {
  const params = useLocalSearchParams<{ q?: string; n?: string }>();
  // Switched off until after launch (core features.js): a link here lands on Home.
  if (!DESCRIBE_SEARCH_ENABLED) return <Redirect href="/(app)" />;
  return <DescribeMatchesStageB query={typeof params.q === 'string' ? params.q : ''} turn={typeof params.n === 'string' ? params.n : ''} />;
}
