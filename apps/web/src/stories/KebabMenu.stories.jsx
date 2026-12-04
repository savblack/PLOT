import { expect, fn, userEvent, within } from 'storybook/test';
import KebabMenu from '../components/KebabMenu.jsx';
import { figma } from './figma.js';

const rename = fn();
const remove = fn();

export default {
  title: 'Components/KebabMenu',
  component: KebabMenu,
  tags: ['interaction-test'],
  parameters: figma('KebabMenu'),
  args: {
    ariaLabel: 'List options',
    items: [
      { label: 'Rename this list', onClick: rename },
      { label: 'Share this list', onClick: () => {}, disabled: true },
      { label: 'Delete this list', onClick: remove, danger: true },
    ],
  },
  decorators: [(Story) => <div style={{ minHeight: 180, display: 'flex', justifyContent: 'flex-end' }}><Story /></div>],
};

export const Closed = {};

// Choosing an item runs it and closes the menu; a disabled item is not a button.
export const OpenAndChoose = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'List options' });
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.queryByRole('button', { name: 'Share this list' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Rename this list' }));
    await expect(rename).toHaveBeenCalledTimes(1);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};
