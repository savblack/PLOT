import { fn } from 'storybook/test';
import ListCover from '../components/ListCover.jsx';
import { figma } from './figma.js';

// Posters are left empty: a poster path comes from TMDB, and stories do not
// hardcode TMDB data. The empty fan is the state a new list starts in.
export default {
  title: 'Components/ListCover',
  component: ListCover,
  parameters: figma('ListCover'),
  args: { name: 'Rainy day rewatches', count: '12 titles', posters: [], size: 200, onOpen: fn() },
};

export const Empty = {};

export const Selecting = { args: { editMode: true, selected: false, onToggleSelect: fn() } };

export const Selected = { args: { editMode: true, selected: true, onToggleSelect: fn() } };

export const Dimmed = { args: { dim: true } };
