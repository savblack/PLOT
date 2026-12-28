import { useLocalSearchParams } from 'expo-router';
import DescribeMatchesStageB from '../../components/stageB/DescribeMatchesStageB';

// The answers to a sentence typed on the floating Describe button (Home and For You).
export default function DescribeScreen() {
  const params = useLocalSearchParams<{ q?: string; n?: string }>();
  return <DescribeMatchesStageB query={typeof params.q === 'string' ? params.q : ''} turn={typeof params.n === 'string' ? params.n : ''} />;
}
