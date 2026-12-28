import { ListCard } from '../components/ListCards.jsx';
import { figma } from './figma.js';

/* The poster card My Lists and History are built from. Poster paths are
   deliberately absent (a TMDB path must come from a real response), so the
   cards show their title placeholders. */

const noop = () => {};

export default {
  title: 'Components/ListCards',
  parameters: figma('ListPageRow'),
  component: ListCard,
};

export const WatchingCard = {
  render: () => (
    <div style={{ width: 120 }}>
      <ListCard title="Severance" img={null} meta="S2 · E4 of 10" progress={40} onOpen={noop} />
    </div>
  ),
};

export const IndividualListStates = {
  render: () => (
    <div style={{ display: 'flex', gap: '1rem' }}>
      <div style={{ width: 150 }}>
        <ListCard title="Private note and review" img={null} meta="Movie" hasPrivateNote hasReview isFavorite onToggleFavorite={noop} onToggleBookmark={noop} onOpen={noop} />
      </div>
      <div style={{ width: 150 }}>
        <ListCard title="Saved to watchlist" img={null} meta="Series" isBookmarked onToggleFavorite={noop} onToggleBookmark={noop} onOpen={noop} />
      </div>
    </div>
  ),
};

export const Selecting = {
  render: () => (
    <div style={{ display: 'flex', gap: '0.75rem' }}>
      <div style={{ width: 120 }}><ListCard title="Selected" img={null} meta="Movie" onOpen={noop} editMode selected onToggleSelect={noop} /></div>
      <div style={{ width: 120 }}><ListCard title="Not selected" img={null} meta="Series" onOpen={noop} editMode onToggleSelect={noop} /></div>
    </div>
  ),
};
