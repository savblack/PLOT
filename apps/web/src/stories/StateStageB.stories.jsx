import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import StateStageB, { StateStageBSkeleton } from '../components/stageB/StateStageB.jsx';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { figma } from './figma.js';

// The one empty and error layout every Stage B screen shares, and the two
// loading skeletons (behind STAGE_B_ENABLED, so these stories are the way to
// see them while the switch is off). The words come from the screen that
// shows the state; these use Home's.
const E = HOME_STAGE_B.states.empty;

function Preview({ kind = 'empty', ...props }) {
  const [pressed, setPressed] = useState(0);
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <StateStageB kind={kind} fill onAction={() => setPressed(n => n + 1)} {...props} />
      <p data-testid="pressed" style={{ position: 'absolute', left: -9999 }}>{`pressed ${pressed}`}</p>
    </div>
  );
}
const frame = (children) => <div style={{ padding: 16, background: 'var(--bg)', minHeight: '100vh' }}>{children}</div>;

export default {
  title: 'States/State (Stage B)',
  component: StateStageB,
  parameters: { ...figma('StateStageB'), layout: 'fullscreen' },
};

export const Empty = { render: () => <Preview title={E.title} body={E.body} action={E.action} /> };
// An error with no words of its own says the shared ones.
export const LoadError = { render: () => <Preview kind="error" /> };
export const TitleOnly = { render: () => <Preview title={E.title} body={null} action={null} /> };
export const LoadingRows = { render: () => frame(<StateStageBSkeleton kind="rows" label={HOME_STAGE_B.states.loading} />) };
export const LoadingShelves = { render: () => frame(<StateStageBSkeleton kind="shelves" label={HOME_STAGE_B.states.loading} />) };

/* ── Interaction tests ── */
export const EmptyHasOneButton = {
  ...Empty,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const state = within(canvas.getByRole('status'));
    await expect(state.getByRole('heading', { name: E.title })).toBeVisible();
    await expect(state.getByText(E.body)).toBeVisible();
    await expect(state.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(state.getByRole('button', { name: E.action }));
    await expect(canvas.getByTestId('pressed')).toHaveTextContent('pressed 1');
  },
};

export const ErrorSaysTheSharedWordsAndRetries = {
  ...LoadError,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // An error is announced at once; an empty page is not.
    const state = within(canvas.getByRole('alert'));
    await expect(state.getByRole('heading', { name: STATE_STAGE_B.error.title })).toBeVisible();
    await expect(state.getByText(STATE_STAGE_B.error.body)).toBeVisible();
    await userEvent.click(state.getByRole('button', { name: STATE_STAGE_B.error.retry }));
    await expect(canvas.getByTestId('pressed')).toHaveTextContent('pressed 1');
  },
};

export const NoButtonWithoutSomethingToDo = {
  tags: ['interaction-test'],
  render: () => frame(<StateStageB title={E.title} body={E.body} action={E.action} />),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: E.title })).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const LoadingIsNamedForScreenReaders = {
  ...LoadingRows,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status', { name: HOME_STAGE_B.states.loading })).toBeInTheDocument();
  },
};
