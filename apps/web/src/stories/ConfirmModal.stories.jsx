import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { CONFIRM_MODAL } from '@plot/core/copy/confirmModal.js';
import { MODERATION } from '@plot/core/copy/moderation.js';
import { figma } from './figma.js';

export default {
  title: 'Components/ConfirmModal',
  component: ConfirmModal,
  tags: ['interaction-test'],
  parameters: { ...figma('ConfirmModal'), layout: 'fullscreen', a11y: { test: 'error' } },
  args: {
    title: 'Remove from list?',
    message: 'This will remove the title from your watchlist. You can add it back any time.',
    confirmLabel: 'Remove',
    danger: false,
    onClose: fn(),
    onConfirm: fn(),
  },
};

export const Default = {
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    const confirm = within(dialog).getByRole('button', { name: 'Remove' });

    // ConfirmModal focuses Cancel from a useEffect, so this cannot be read on
    // the same tick the story renders. Reading it synchronously passed in the
    // vitest run and failed in Chromatic, which is the race, not the renderer.
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.click(confirm);
    await expect(args.onConfirm).toHaveBeenCalledOnce();
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};

export const Danger = {
  args: {
    title: 'Delete this list?',
    message: 'This permanently deletes the list and everything in it. This can\'t be undone.',
    confirmLabel: 'Delete',
    danger: true,
  },
};

// A title that names the brand lowercase draws the logo in place of the word,
// and the dialog is still announced as the full sentence.
export const BrandInTitle = {
  args: {
    title: SETTINGS_VIEW.page.signOutTitle,
    message: SETTINGS_VIEW.page.signOutMessage,
    confirmLabel: SETTINGS_VIEW.signOut,
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = body.getByRole('dialog', { name: SETTINGS_VIEW.page.signOutTitle });
    // The wordmark is drawn, not typed: no live "plot" text in the title.
    // Not toBeVisible: the card is still fading in when this runs.
    await expect(dialog.querySelector('p svg')).not.toBeNull();
    await expect(dialog.querySelector('p').textContent).toBe('Sign out of ?');
  },
};

// A title that carries someone else's text opts out, so a username that is or
// contains "plot" is never drawn as the logo (block dialog, 30 Dec 2026).
export const UsernameInTitle = {
  args: {
    title: MODERATION.blockTitle('plot'),
    wordmark: false,
    message: MODERATION.blockBody,
    confirmLabel: MODERATION.blockConfirm,
    danger: true,
  },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Block plot?' });
    await expect(dialog.querySelector('p svg')).toBeNull();
    await expect(dialog.querySelector('p').textContent).toBe('Block plot?');
  },
};

export const WithConfirmPhrase = {
  args: {
    title: 'Delete your account?',
    message: 'This permanently deletes your account and all your data.',
    confirmLabel: 'Delete account',
    danger: true,
    confirmPhrase: 'delete',
  },
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    const input = within(dialog).getByLabelText('Type "delete" to confirm');
    const confirm = within(dialog).getByRole('button', { name: 'Delete account' });

    await expect(confirm).toBeDisabled();
    await userEvent.type(input, 'delete');
    await expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await expect(args.onConfirm).toHaveBeenCalledWith('delete');
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};

export const ConfirmThrows = {
  args: {
    onConfirm: fn(async () => { throw new TypeError('Failed to fetch'); }),
  },
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Remove' });

    await userEvent.click(confirm);
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(CONFIRM_MODAL.failed);
    await expect(args.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(confirm).toBeEnabled());
  },
};
