import Avatar from '../components/Avatar.jsx';
import { figma } from './figma.js';

// No photo here on purpose: the initial is the state worth checking, and a
// story should not depend on an image host.
export default {
  title: 'Components/Avatar',
  component: Avatar,
  parameters: figma('Avatar'),
  args: { name: 'Savannah' },
};

export const Default = {};

export const Sizes = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
    {[24, 32, 40, 72].map(size => <Avatar key={size} name="Savannah" size={size} />)}
  </div>
);

export const Tones = () => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
    {['neutral', 'raised', 'accent'].map(tone => <Avatar key={tone} name={tone} tone={tone} />)}
  </div>
);

export const Stacked = () => (
  <div style={{ display: 'flex', alignItems: 'center' }}>
    {['Ada', 'Bo', 'Cy'].map((name, i) => (
      <span key={name} style={{ marginLeft: i ? -10 : 0 }}><Avatar name={name} stacked /></span>
    ))}
  </div>
);

export const NoName = { args: { name: '' } };
