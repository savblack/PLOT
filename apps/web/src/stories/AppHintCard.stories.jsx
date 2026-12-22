import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import AppHintCardView from '../components/stageB/AppHintCardView.jsx';
import { APP_HINTS } from '@plot/core/copy/appHints.js';

// The hint on Home (core appHints.js picks one). Storybook has no account:
// each story hands the view one hint and records what a press would do.
const page = (children) => <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)' }}>{children}</div>;

function Hint({ hint }) {
  const [state, setState] = useState('showing');
  return page(
    <>
      {state === 'showing' && <AppHintCardView hint={hint} onAction={() => setState('used')} onDismiss={() => setState('put away')} />}
      <p data-testid="state" style={{ position: 'absolute', left: -9999 }}>{state}</p>
    </>,
  );
}

export default { title: 'Home/Hint (Stage B)', component: Hint, parameters: { layout: 'fullscreen' } };

const H = APP_HINTS.hints;

export const MakePlotYours = {
  args: { hint: { id: 'make-plot-yours', target: 'themes', subject: null } },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: H['make-plot-yours'].title })).toBeVisible();
    // Make Plot yours sits on the pink tint; every other tip on the sage one.
    await expect(canvasElement.querySelector('.ah-card')).toHaveClass('ah-card--pink');
    await expect(canvas.getByText(H['make-plot-yours'].body)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: H['make-plot-yours'].action }));
    await expect(canvas.getByTestId('state')).toHaveTextContent('used');
  },
};

export const Rate = {
  args: { hint: { id: 'rate', target: 'title', subject: { tmdb_id: 1, media_type: 'tv', title: 'A show you finished' } } },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(H.rate.body('A show you finished'))).toBeVisible();
    await expect(canvasElement.querySelector('.ah-card')).toHaveClass('ah-card--sage');
    await userEvent.click(canvas.getByRole('button', { name: APP_HINTS.dismiss(H.rate.title) }));
    await expect(canvas.getByTestId('state')).toHaveTextContent('put away');
  },
};

export const Search = { args: { hint: { id: 'search', target: 'search', subject: null } } };
export const Import = { args: { hint: { id: 'import', target: 'import', subject: null } } };
export const Reminders = { args: { hint: { id: 'reminders', target: 'reminders', subject: null } } };
