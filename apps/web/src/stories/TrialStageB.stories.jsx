import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import TrialStageBChoiceView from '../components/stageB/TrialStageBChoiceView.jsx';
import TrialStageBNoticeView, { TrialStageBReadOnlyView } from '../components/stageB/TrialStageBNoticeView.jsx';
import TrialStageBPremiumView, { TrialStageBPremiumDuringView } from '../components/stageB/TrialStageBPremiumView.jsx';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { TRIAL_STAGE_B } from '@plot/core/copy/trialStageB.js';
import { VIEW_TITLES } from '@plot/core/navigation.js';
import { figma } from './figma.js';

// The 14 days of everything (behind STAGE_B_ENABLED, so these stories are the
// way to see them while the switch is off). Storybook has no account and no
// billing server: each story hands the view a made-up answer and records what
// a press would save or send to checkout. Nothing here can save a choice or
// start a real checkout.
const T = TRIAL_STAGE_B;
const N = T.notice;
const Q = T.choice;
const P = SETTINGS_STAGE_B.paywall;
const NAMES = FREE_PLAN.names;
const log = [];
const page = (children) => <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)' }}>{children}</div>;
const billingState = (over = {}) => ({
  checkoutAvailable: true, busy: false, error: null, billingReady: true, trialEligible: false,
  startCheckout: (plan) => { log.push(`checkout ${plan}`); },
  ...over,
});
const saved = (type) => ({ ok: true, freeType: type, alreadyChosen: false });

/* ── The note on Home, the read-only note ── */
function Notice({ stage, daysLeft }) {
  const [state, setState] = useState('showing');
  return page(
    <>
      {state !== 'put away' && <TrialStageBNoticeView stage={stage} daysLeft={daysLeft} onSeePremium={() => setState('premium')} onDismiss={() => setState('put away')} />}
      {state === 'premium' && <TrialStageBPremiumDuringView onClose={() => setState('showing')} />}
      <p data-testid="state" style={{ position: 'absolute', left: -9999 }}>{state}</p>
    </>,
  );
}

/* ── The question ── */
function Question({ answer = saved, counts = null, change = false, dismissable = false }) {
  const [state, setState] = useState('asking');
  const onChoose = async (type) => {
    log.push(`choose ${type}`);
    const result = answer(type);
    if (result.ok && !change) setState(`kept ${type}`);
    return result;
  };
  return page(
    <MemoryRouter>
      {state === 'asking' && (
        <TrialStageBChoiceView
          onChoose={onChoose}
          onKeepEverything={() => setState('premium')}
          onDismiss={dismissable ? () => setState('put away') : undefined}
          counts={counts}
          change={change ? { current: 'screen', onClose: () => setState('closed') } : null}
        />
      )}
      {state === 'premium' && <TrialStageBPremiumView premium={billingState()} onClose={() => setState('asking')} />}
      <p data-testid="state" style={{ position: 'absolute', left: -9999 }}>{state}</p>
    </MemoryRouter>,
  );
}

export default {
  title: 'Premium/Trial (Stage B)',
  component: TrialStageBChoiceView,
  parameters: { ...figma('TrialStageB'), layout: 'fullscreen' },
};

export const Day1PremiumIsOn = { render: () => <Notice stage="start" /> };
export const Day10Reminder = { render: () => <Notice stage="days" daysLeft={4} /> };
export const Day13Reminder = { render: () => <Notice stage="tomorrow" /> };
export const Day14Reminder = { render: () => <Notice stage="today" /> };
export const Day15Choose = { render: () => <Question /> };
export const Day15ChooseCanBePutAway = { render: () => <Question dismissable /> };
export const Day15ChooseWithCounts = { render: () => <Question counts={{ screen: 48, books: 12, games: 0 }} /> };
export const ChangeFromSettings = { render: () => <Question change /> };
export const ReadOnlyNote = { render: () => page(<TrialStageBReadOnlyView onSeePremium={() => {}} />) };
export const SeePremiumDuringTheTrial = { render: () => page(<TrialStageBPremiumDuringView onClose={() => {}} />) };
export const AddACard = { render: () => page(<TrialStageBPremiumView premium={billingState()} onClose={() => {}} />) };

/* ── Interaction tests ── */
export const FirstDayIsOnlyANote = {
  ...Day1PremiumIsOn,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: N.start.title })).toBeVisible();
    await expect(canvas.getByText(N.start.body)).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const ReminderOpensPremiumAndCanBePutAway = {
  ...Day10Reminder,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await expect(canvas.getByRole('heading', { name: N.days.title(4) })).toBeVisible();
    await expect(canvas.getByText(N.days.body(4))).toBeVisible();
    // See Premium while the days run: Premium is on, nothing is for sale yet.
    await userEvent.click(canvas.getByRole('button', { name: N.seePremium }));
    await waitFor(() => expect(body.getByRole('dialog', { name: T.premium.title })).toBeVisible());
    await expect(body.getByText(T.premium.during.body)).toBeVisible();
    await expect(body.queryByRole('radiogroup')).toBeNull();
    await userEvent.click(body.getByRole('button', { name: T.premium.during.gotIt }));
    await expect(canvas.getByTestId('state')).toHaveTextContent('showing');
    await userEvent.click(canvas.getByRole('button', { name: N.notNow }));
    await expect(canvas.queryByRole('heading', { name: N.days.title(4) })).toBeNull();
  },
};

export const NotNowPutsTheQuestionAway = {
  ...Day15ChooseCanBePutAway,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    log.length = 0;
    const canvas = within(canvasElement);
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole('dialog', { name: Q.title })).toBeVisible());
    // It says what skipping leaves, and nothing is saved by putting it away.
    await expect(body.getByText(`${Q.footnote} ${Q.skipNote}`)).toBeVisible();
    await userEvent.click(body.getByRole('button', { name: Q.skip }));
    await expect(log).toEqual([]);
    await expect(canvas.getByTestId('state')).toHaveTextContent('put away');
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
  },
};

export const TomorrowAndTodayHaveTheirOwnWords = {
  ...Day13Reminder,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: N.tomorrow.title })).toBeVisible();
    await expect(canvas.getByRole('button', { name: N.seePremium })).toBeVisible();
    await expect(canvas.getByRole('button', { name: N.notNow })).toBeVisible();
  },
};

export const NothingIsPickedUntilYouPick = {
  ...Day15Choose,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    log.length = 0;
    const canvas = within(canvasElement);
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole('dialog', { name: Q.title })).toBeVisible());
    // The rows are the ones the rule allows, and none is picked for them.
    const rows = body.getAllByRole('radio');
    await expect(rows.map(row => row.textContent)).toEqual([NAMES.screen, NAMES.books, NAMES.games, NAMES.anime]);
    for (const row of rows) await expect(row).toHaveAttribute('aria-checked', 'false');
    const stayFree = body.getByRole('button', { name: Q.stayFree });
    await expect(stayFree).toBeDisabled();
    await expect(body.getByText(Q.footnote)).toBeVisible();
    await userEvent.click(body.getByRole('radio', { name: NAMES.screen }));
    await expect(body.getByText(`${Q.footnote} ${Q.keeps(NAMES.screen)}`)).toBeVisible();
    await userEvent.click(stayFree);
    await expect(log).toEqual(['choose screen']);
    await expect(canvas.getByTestId('state')).toHaveTextContent('kept screen');
  },
};

export const TheQuestionCannotBeClosedButSettingsIsReachable = {
  ...Day15Choose,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const dialog = body.getByRole('dialog', { name: Q.title });
    await waitFor(() => expect(dialog).toHaveFocus());
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    await expect(canvas.getByTestId('state')).toHaveTextContent('asking');
    await expect(body.getByRole('link', { name: VIEW_TITLES.settings })).toHaveAttribute('href', '/settings');
  },
};

export const KeepEverythingOpensThePlansAndNotNowComesBack = {
  ...Day15Choose,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    log.length = 0;
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(body.getByRole('button', { name: Q.keepEverything }));
    await waitFor(() => expect(body.getByRole('dialog', { name: T.premium.title })).toBeVisible());
    await expect(body.getByText(T.premium.ended.body)).toBeVisible();
    // Premium is $24 a year or $3 a month. Yearly is chosen first.
    const yearly = body.getByRole('radio', { name: new RegExp(`^${P.yearly}`) });
    const monthly = body.getByRole('radio', { name: new RegExp(`^${P.monthly}`) });
    await expect(yearly).toHaveTextContent('$24 a year');
    await expect(monthly).toHaveTextContent('$3 a month');
    await expect(yearly).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(monthly);
    // The plan on screen is the plan a press sends, through the live button.
    await userEvent.click(body.getByRole('button', { name: PLANS_PAGE.upgradeAction }));
    await expect(log).toEqual(['checkout monthly']);
    await userEvent.click(body.getByRole('button', { name: P.notNow }));
    await expect(canvas.getByTestId('state')).toHaveTextContent('asking');
    await waitFor(() => expect(body.getByRole('dialog', { name: Q.title })).toBeVisible());
  },
};

export const ArrowKeysMoveBetweenRows = {
  ...Day15Choose,
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    const first = body.getByRole('radio', { name: NAMES.screen });
    first.focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(first).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{ArrowDown}');
    const second = body.getByRole('radio', { name: NAMES.books });
    await expect(second).toHaveAttribute('aria-checked', 'true');
    await expect(second).toHaveFocus();
  },
};

export const AFailedSaveSaysSoAndCanBeTriedAgain = {
  render: () => <Question answer={() => ({ ok: false, freeType: null, alreadyChosen: false })} />,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    await userEvent.click(body.getByRole('radio', { name: NAMES.games }));
    await userEvent.click(body.getByRole('button', { name: Q.stayFree }));
    await expect(body.getByRole('alert')).toHaveTextContent(Q.failed);
    await expect(within(canvasElement).getByTestId('state')).toHaveTextContent('asking');
    await expect(body.getByRole('button', { name: Q.stayFree })).toBeEnabled();
  },
};

export const AnsweredSomewhereElseSaysWhatWasChosen = {
  render: () => <Question answer={() => ({ ok: false, freeType: 'books', alreadyChosen: true })} />,
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    await userEvent.click(body.getByRole('radio', { name: NAMES.games }));
    await userEvent.click(body.getByRole('button', { name: Q.stayFree }));
    await expect(body.getByRole('alert')).toHaveTextContent(Q.taken(NAMES.books));
  },
};

export const CountsShowWhenGiven = {
  ...Day15ChooseWithCounts,
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    await expect(body.getByRole('radio', { name: new RegExp(`^${NAMES.screen}`) })).toHaveTextContent(Q.count(48));
    await expect(body.getByRole('radio', { name: new RegExp(`^${NAMES.games}`) })).toHaveTextContent(Q.count(0));
  },
};

export const ChangingLeavesOutTheOneKeptAndCanBeCancelled = {
  ...ChangeFromSettings,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    log.length = 0;
    const canvas = within(canvasElement);
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole('dialog', { name: T.change.title })).toBeVisible());
    await expect(body.getByText(T.change.body(NAMES.screen))).toBeVisible();
    await expect(body.getAllByRole('radio').map(row => row.textContent)).toEqual([NAMES.books, NAMES.games, NAMES.anime]);
    // No pitch when changing: nothing to buy, and no Settings link (they are there).
    await expect(body.queryByRole('button', { name: Q.keepEverything })).toBeNull();
    await expect(body.queryByRole('link')).toBeNull();
    await expect(body.getByText(T.change.note)).toBeVisible();
    await userEvent.click(body.getByRole('radio', { name: NAMES.books }));
    await userEvent.click(body.getByRole('button', { name: T.change.confirm(NAMES.books) }));
    await expect(log).toEqual(['choose books']);
    await expect(canvas.getByTestId('state')).toHaveTextContent('closed');
  },
};

export const TooSoonToChangeSaysSo = {
  render: () => <Question change answer={() => ({ ok: false, freeType: 'screen', alreadyChosen: true })} />,
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    await userEvent.click(body.getByRole('radio', { name: NAMES.games }));
    await userEvent.click(body.getByRole('button', { name: T.change.confirm(NAMES.games) }));
    await expect(body.getByRole('alert')).toHaveTextContent(T.change.tooSoon);
  },
};

export const ReadOnlyNoteNamesWhatIsReadOnly = {
  ...ReadOnlyNote,
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: new RegExp(`^${T.readOnly.title(NAMES.screen)}`) })).toBeVisible();
    await expect(canvas.getByText(T.readOnly.tag)).toBeVisible();
    await expect(canvas.getByText(T.readOnly.body.screen)).toBeVisible();
    await expect(canvas.getByRole('button', { name: T.readOnly.seePremium })).toBeVisible();
  },
};
