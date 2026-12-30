import { useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import PaywallStageBView from '../components/stageB/PaywallStageBView.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { figma } from './figma.js';

// The Premium paywall. Storybook has no billing server, so each
// story hands the sheet a made-up billing state and records what a press would
// send to checkout. Nothing here can start a real checkout.
const P = SETTINGS_STAGE_B.paywall;
const S = PLANS_PAGE.upgradeSheet;
const pressed = [];
const billingState = (over = {}) => ({
  checkoutAvailable: true, busy: false, error: null, billingReady: true, trialEligible: false,
  startCheckout: (plan) => { pressed.push(plan); },
  ...over,
});

function Preview({ premium }) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)' }}>
      <button type="button" onClick={() => setOpen(true)}>Open the paywall</button>
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{open ? 'open' : 'closed'}</p>
      {open && <PaywallStageBView premium={premium} onClose={() => setOpen(false)} />}
    </div>
  );
}
const view = (premium) => ({ render: () => <Preview premium={premium} /> });

export default {
  title: 'Premium/Paywall (Stage B)',
  component: PaywallStageBView,
  parameters: { ...figma('PaywallStageB'), layout: 'fullscreen' },
};

// Someone who has subscribed before: no trial, so the button is Upgrade.
export const Offer = view(billingState());
// Someone who has never subscribed: the button promises the free trial.
export const FreeTrial = view(billingState({ trialEligible: true }));
// Checkout is not open: a waitlist link, no plans and no price.
export const CheckoutClosed = view(billingState({ checkoutAvailable: false }));
export const Opening = view(billingState({ busy: true }));
export const CouldNotStart = view(billingState({ error: PLANS_PAGE.checkoutMessage }));

/* ── Interaction tests ── */
export const PlansAndPrice = {
  ...view(billingState()),
  tags: ['interaction-test'],
  play: async () => {
    pressed.length = 0;
    const body = within(document.body);
    // The sheet fades in, so the first look waits for it.
    await waitFor(() => expect(body.getByRole('heading', { name: P.title })).toBeVisible());
    await expect(body.getByText(P.subtitle)).toBeVisible();
    for (const feature of P.features) await expect(body.getByText(feature)).toBeVisible();
    const yearly = body.getByRole('radio', { name: new RegExp(`^${P.yearly}`) });
    const monthly = body.getByRole('radio', { name: new RegExp(`^${P.monthly}`) });
    // Premium is $24 a year or $3 a month. Yearly is chosen first.
    await expect(yearly).toHaveTextContent('$24 a year');
    await expect(monthly).toHaveTextContent('$3 a month');
    await expect(yearly).toHaveAttribute('aria-checked', 'true');
    await expect(body.getByText(S.price.yearly)).toBeVisible();
    // Checkout charges in local currency, as the Plans page says (#2171).
    await expect(body.getByText(PLANS_PAGE.premium.localCurrency)).toBeVisible();
    await userEvent.click(monthly);
    await expect(monthly).toHaveAttribute('aria-checked', 'true');
    await expect(yearly).toHaveAttribute('aria-checked', 'false');
    await expect(body.getByText(S.price.monthly)).toBeVisible();
    // The plan on screen is the plan a press sends.
    await userEvent.click(body.getByRole('button', { name: PLANS_PAGE.upgradeAction }));
    await expect(pressed).toEqual(['monthly']);
  },
};

export const TrialIsPromisedOnlyWhenBillingSaysSo = {
  ...view(billingState({ trialEligible: true })),
  tags: ['interaction-test'],
  play: async () => {
    pressed.length = 0;
    const body = within(document.body);
    await waitFor(() => expect(body.getByText(S.afterTrial.yearly)).toBeVisible());
    await expect(body.queryByRole('button', { name: PLANS_PAGE.upgradeAction })).toBeNull();
    await userEvent.click(body.getByRole('button', { name: PLANS_PAGE.startTrialAction }));
    await expect(pressed).toEqual(['yearly']);
  },
};

export const ArrowKeysMoveBetweenPlans = {
  ...view(billingState()),
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    const yearly = body.getByRole('radio', { name: new RegExp(`^${P.yearly}`) });
    yearly.focus();
    await userEvent.keyboard('{ArrowRight}');
    const monthly = body.getByRole('radio', { name: new RegExp(`^${P.monthly}`) });
    await expect(monthly).toHaveAttribute('aria-checked', 'true');
    await expect(monthly).toHaveFocus();
  },
};

export const NotNowAndEscapeClose = {
  ...view(billingState()),
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    const canvas = within(canvasElement);
    const dialog = body.getByRole('dialog', { name: P.title });
    // Focus opens on the sheet itself; Shift+Tab from there wraps inside it.
    await waitFor(() => expect(dialog).toHaveFocus());
    fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
    await expect(body.getByRole('button', { name: P.notNow })).toHaveFocus();
    await userEvent.click(body.getByRole('button', { name: P.notNow }));
    await expect(canvas.getByText('closed')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Open the paywall' }));
    await expect(canvas.getByText('open')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    await expect(canvas.getByText('closed')).toBeInTheDocument();
  },
};

export const ClosedCheckoutOffersTheWaitlist = {
  ...view(billingState({ checkoutAvailable: false, trialEligible: true })),
  tags: ['interaction-test'],
  play: async () => {
    const body = within(document.body);
    await expect(body.getByRole('link', { name: PLANS_PAGE.waitlistAction })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
    await expect(body.queryByRole('radiogroup')).toBeNull();
    await expect(body.queryByRole('button', { name: PLANS_PAGE.startTrialAction })).toBeNull();
    await waitFor(() => expect(body.getByText(PLANS_PAGE.checkoutClosedDetail)).toBeVisible());
  },
};

export const WhileCheckoutOpensNothingElseCanBePressed = {
  ...view(billingState({ busy: true })),
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    await expect(body.getByRole('button', { name: PLANS_PAGE.premium.opening })).toBeDisabled();
    await expect(body.getByRole('button', { name: P.notNow })).toBeDisabled();
    for (const radio of body.getAllByRole('radio')) await expect(radio).toBeDisabled();
    // Escape does not drop a checkout that is on its way.
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    await expect(within(canvasElement).getByText('open')).toBeInTheDocument();
  },
};

export const AFailedStartSaysSo = {
  ...view(billingState({ error: PLANS_PAGE.checkoutMessage })),
  tags: ['interaction-test'],
  play: async () => {
    await expect(within(document.body).getByRole('alert')).toHaveTextContent(PLANS_PAGE.checkoutMessage);
  },
};
