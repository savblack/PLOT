import ProfileBadges from '../components/ProfileBadges.jsx';
import { figma } from './figma.js';

export default {
  title: 'Components/ProfileBadges',
  parameters: figma('PremiumBadge'),
  component: ProfileBadges,
  argTypes: {
    isPremium: { control: 'boolean' },
    size: { control: { type: 'range', min: 12, max: 32, step: 1 } },
  },
  args: {
    isPremium: true,
    size: 15,
  },
};

const Name = ({ children, ...rest }) => (
  <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
    {children}
    <ProfileBadges {...rest} />
  </div>
);

export const Default = {
  render: (args) => <Name {...args}>Sam Rivera</Name>,
};

// Both states side by side.
export const AllStates = () => (
  <div style={{ display: 'grid', gap: '0.75rem' }}>
    <Name isPremium={false}>No badge</Name>
    <Name isPremium>Premium</Name>
  </div>
);

// Profile-header size, where the glyph detail has to hold up.
export const Large = () => (
  <div style={{ fontWeight: 600, fontSize: '1.6rem', color: 'var(--text-primary)' }}>
    Sam Rivera
    <ProfileBadges isPremium size={24} />
  </div>
);
