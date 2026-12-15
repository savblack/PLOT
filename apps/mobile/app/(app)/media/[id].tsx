import { useLocalSearchParams } from 'expo-router';
import MediaItemView from '../../../components/MediaItemView';

// A book's, audiobook's or game's own page. The view sends you back while
// books and games are switched off (MEDIA_CATALOG_ENABLED).
export default function MediaItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MediaItemView itemId={typeof id === 'string' ? id : ''} />;
}
