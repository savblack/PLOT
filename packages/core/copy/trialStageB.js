// The 14 days of everything (Stage B; Figma "Web / Trial" and "Mobile /
// Trial"): the note on Home while they run, the question when they end, the
// read-only note, and the Premium sheet in both. Shared by web and iPhone. A
// string another catalog module already owns is read from there. The things a
// person can keep are named by FREE_PLAN.names, never called "types".

import { COMMON } from './common.js';
import { FREE_PLAN } from './freePlan.js';
import { PLANS_PAGE } from './plansPage.js';
import { RATE_PROMPT } from './ratePrompt.js';
import { SETTINGS_STAGE_B } from './settingsStageB.js';
import { titleCount } from '../listCollections.js';

// "$24 a year or $3 a month", from the prices the paywall shows.
const PRICES = `${PLANS_PAGE.upgradeSheet.yearlyPrice} or ${PLANS_PAGE.upgradeSheet.monthlyPrice}`;

export const TRIAL_STAGE_B = {
  // The card under the greeting on Home.
  notice: {
    label: 'Your 14 days of Premium',
    start: {
      title: 'Premium is on for 14 days',
      // Everything in Premium opens for the 14 days (Savannah, 25 Dec 2026),
      // through @plot/core/freeType.js premiumExtrasOn.
      body: 'Everything in Premium is unlocked, from all your media to themes, pinned shelves and unlimited lists. No card needed. After that, you choose one to keep free: movies and TV, books, games, or anime and manga.',
    },
    days: {
      title: (days) => `${days} days of Premium left`,
      body: (days) => `In ${days} days you pick one to keep free. The rest become read-only unless you keep Premium.`,
    },
    tomorrow: {
      title: 'Premium ends tomorrow',
      body: 'Nothing gets deleted. Tomorrow you pick what stays free: movies and TV, books, games, or anime and manga. The rest become read-only unless you keep Premium.',
    },
    today: {
      title: 'Premium ends today',
      body: 'Keep Premium to carry on with all your media. Otherwise, tomorrow you pick one to keep free.',
    },
    seePremium: COMMON.seePremium,
    notNow: RATE_PROMPT.dismiss,
  },

  // The card on a page whose controls are hidden. `name` is FREE_PLAN.names[...].
  readOnly: {
    tag: 'Read-only',
    title: (name) => `${name} are read-only`,
    body: {
      screen: 'Your movies and TV are safe and you can still open them. Add Premium to save, rate and update them again.',
    },
    seePremium: COMMON.seePremium,
  },

  // The question when the 14 days are over.
  choice: {
    title: 'Your 14 days of Premium are over',
    body: 'Nothing was deleted. Pick what stays free. The rest becomes read-only until you add Premium.',
    optionsLabel: FREE_PLAN.choice.pickHeading,
    // "48 titles", or "Nothing yet".
    count: (count) => titleCount(count),
    keepEverything: 'Keep everything',
    skip: FREE_PLAN.choice.skip,
    skipNote: FREE_PLAN.choice.skipNote,
    stayFree: 'Stay free',
    saving: FREE_PLAN.choice.saving,
    footnote: `Keep everything is Plot Premium: ${PRICES}. You add a card on the next step.`,
    keeps: (name) => `Stay free keeps ${name}.`,
    failed: FREE_PLAN.choice.failed,
    taken: FREE_PLAN.choice.taken,
  },

  // The same dialog, opened from Settings to change an earlier answer.
  change: {
    title: FREE_PLAN.settings.changeTitle,
    body: FREE_PLAN.settings.changeBody,
    note: FREE_PLAN.settings.changeAgain,
    confirm: FREE_PLAN.choice.confirm,
    pick: FREE_PLAN.choice.pickHeading,
    cancel: COMMON.cancel,
    tooSoon: FREE_PLAN.settings.tooSoon,
  },

  // The Premium sheet: opened from a reminder while the days run, and after
  // "Keep everything" once they are over. Its feature list, plans and button
  // are the paywall's (SETTINGS_STAGE_B.paywall, PLANS_PAGE).
  premium: {
    title: SETTINGS_STAGE_B.paywall.title,
    during: {
      body: 'It’s on, and it’s free until day 15. No card needed. When your 14 days end, you can keep Premium or pick what stays free.',
      gotIt: 'Got it',
      note: `If you keep Premium after day 15: ${PRICES}. Cancel anytime in Settings.`,
    },
    ended: {
      body: 'Your 14 free days are over. Add a card to keep all your media going.',
    },
  },
};
