import Icon from '../components/Icon.jsx';
import { ICON_PATHS, FILLABLE_ICONS } from '@plot/core/icons.js';
import { figma } from './figma.js';

const cell = { display: 'grid', justifyItems: 'center', gap: 8, fontSize: '0.75rem', color: 'var(--text-muted)' };

// Every shared icon, read from the same list both apps draw from, so a new one
// shows up here without touching this file.
function Sheet({ filled = false }) {
  const names = Object.keys(ICON_PATHS).filter(name => !filled || FILLABLE_ICONS.has(name));
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, color: 'var(--text-primary)' }}>
      {names.map(name => (
        <div key={name} style={cell}>
          <Icon name={name} size={24} filled={filled} label={name} />
          {name}
        </div>
      ))}
    </div>
  );
}

export default {
  title: 'Components/Icon',
  component: Sheet,
  parameters: figma('Icons'),
};

export const Outline = {};

export const Filled = { args: { filled: true } };
