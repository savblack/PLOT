import { useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import DeleteAccountStageBView from '../components/stageB/DeleteAccountStageBView.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { figma } from './figma.js';

// Delete account. The delete here is made up: it records the
// phrase it was sent and answers as told. No account can be deleted from
// Storybook.
const D = SETTINGS_STAGE_B.deleteAccount;
const sentPhrases = [];

function Preview({ answer = { ok: true } }) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)' }}>
      <button type="button" onClick={() => setOpen(true)}>Open delete account</button>
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{open ? 'open' : 'closed'}</p>
      {open && <DeleteAccountStageBView onConfirm={async (typed) => { sentPhrases.push(typed); return answer; }} onClose={() => setOpen(false)} />}
    </div>
  );
}

export default {
  title: 'Settings/Delete account (Stage B)',
  component: DeleteAccountStageBView,
  parameters: { ...figma('DeleteAccountStageB'), layout: 'fullscreen' },
};

export const Confirm = { render: () => <Preview /> };
export const CouldNotDelete = { render: () => <Preview answer={{ ok: false, error: 'Could not reach Plot. Check your connection and try again.' }} /> };

/* ── Interaction tests ── */
export const LockedUntilThePhraseIsTyped = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    sentPhrases.length = 0;
    const body = within(document.body);
    const dialog = body.getByRole('dialog', { name: D.title });
    await expect(dialog).toHaveAccessibleDescription(`${D.message} ${D.exportFirst}`);
    const confirm = body.getByRole('button', { name: D.confirm });
    const field = body.getByLabelText(D.typeToConfirm(D.phrase));
    await expect(confirm).toBeDisabled();
    await userEvent.type(field, 'delete');
    await expect(confirm).toBeDisabled();
    // Enter cannot get past the lock either.
    await userEvent.keyboard('{Enter}');
    await expect(sentPhrases).toEqual([]);
    await userEvent.type(field, ' account');
    await expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(within(canvasElement).getByText('closed')).toBeInTheDocument());
    // The phrase goes on exactly as typed; the server checks it again.
    await expect(sentPhrases).toEqual(['delete account']);
  },
};

export const DeleteIsTheDangerRed = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async () => {
    const body = within(document.body);
    await userEvent.type(body.getByLabelText(D.typeToConfirm(D.phrase)), D.phrase);
    const confirm = body.getByRole('button', { name: D.confirm });
    // Never the accent: the button's ink is the danger red, in the shade
    // that stays readable on its own tint (--danger-on-dim, tokens.css).
    const probe = document.createElement('span');
    probe.style.color = 'var(--danger-on-dim)';
    document.body.appendChild(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();
    await expect(getComputedStyle(confirm).color).toBe(danger);
  },
};

export const AFailedDeleteStaysOpenAndSaysWhy = {
  tags: ['interaction-test'],
  render: () => <Preview answer={{ ok: false, error: 'Could not reach Plot. Check your connection and try again.' }} />,
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    await userEvent.type(body.getByLabelText(D.typeToConfirm(D.phrase)), ' Delete Account ');
    await userEvent.click(body.getByRole('button', { name: D.confirm }));
    await expect(await body.findByRole('alert')).toHaveTextContent('Could not reach Plot.');
    await expect(within(canvasElement).getByText('open')).toBeInTheDocument();
    // It can be tried again.
    await expect(body.getByRole('button', { name: D.confirm })).toBeEnabled();
  },
};

export const CancelAndEscapeClose = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    sentPhrases.length = 0;
    const body = within(document.body);
    const canvas = within(canvasElement);
    await userEvent.click(body.getByRole('button', { name: D.cancel }));
    await expect(canvas.getByText('closed')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Open delete account' }));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    await expect(canvas.getByText('closed')).toBeInTheDocument();
    await expect(sentPhrases).toEqual([]);
  },
};
