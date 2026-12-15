import EmptyState from '../components/EmptyState.jsx';
import Icon from '../components/Icon.jsx';
import { figma } from './figma.js';

export default {
  title: 'Components/EmptyState',
  component: EmptyState,
  parameters: figma('EmptyState'),
};

export const Empty = {
  args: {
    icon: <Icon name="bookmark" size={24} />,
    title: 'Nothing saved here yet',
    body: 'Save a title and it shows up in this list.',
    action: <button type="button" className="btn btn-primary btn-sm">Find a title</button>,
  },
};

// role="alert" is for a failure, so a screen reader hears it straight away.
export const Failure = {
  args: {
    role: 'alert',
    title: 'This list did not load',
    body: 'Something went wrong on our side. Your saved titles are safe.',
    action: <button type="button" className="btn btn-secondary btn-sm">Load it again</button>,
  },
};

export const TitleOnly = { args: { title: 'No matches in this list' } };
