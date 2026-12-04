import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import SearchField from '../components/SearchField.jsx';
import { COMMON } from '@plot/core/copy/common.js';
import { figma } from './figma.js';

const PLACEHOLDER = 'Find a title in this list';

function Preview({ initial = '' }) {
  const [value, setValue] = useState(initial);
  return (
    <div style={{ maxWidth: 360 }}>
      <SearchField value={value} onChange={setValue} placeholder={PLACEHOLDER} />
    </div>
  );
}

export default {
  title: 'Components/SearchField',
  component: Preview,
  tags: ['interaction-test'],
  parameters: figma('SearchField'),
};

export const Empty = {};

export const Filled = { args: { initial: 'the bear' } };

// The clear button only exists while there is something to clear.
export const TypeThenClear = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('searchbox', { name: PLACEHOLDER });
    await expect(canvas.queryByRole('button', { name: COMMON.clearSearch })).toBeNull();
    await userEvent.type(input, 'dune');
    await userEvent.click(canvas.getByRole('button', { name: COMMON.clearSearch }));
    await expect(input).toHaveValue('');
    await expect(canvas.queryByRole('button', { name: COMMON.clearSearch })).toBeNull();
  },
};
