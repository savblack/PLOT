import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import Segmented from '../components/Segmented.jsx';
import { figma } from './figma.js';

const LAYOUT = [{ value: 'grid', label: 'Grid' }, { value: 'rows', label: 'Rows' }];
const SCOPE = [{ value: 'ahead', label: 'Coming up' }, { value: 'out', label: 'Out now' }, { value: 'both', label: 'Everything' }];

// The component is controlled, so the story holds the value the way a page does.
function Preview({ options = LAYOUT, ariaLabel = 'Layout' }) {
  const [value, setValue] = useState(options[0].value);
  return <Segmented options={options} value={value} onChange={setValue} ariaLabel={ariaLabel} />;
}

export default {
  title: 'Components/Segmented',
  component: Preview,
  tags: ['interaction-test'],
  parameters: figma('Segmented'),
};

export const TwoOptions = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getByRole('tab', { name: 'Rows' });
    await userEvent.click(rows);
    await expect(rows).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getByRole('tab', { name: 'Grid' })).toHaveAttribute('aria-selected', 'false');
  },
};

export const ThreeOptions = { args: { options: SCOPE, ariaLabel: 'Which releases' } };
