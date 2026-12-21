// Copy for the free plan after the 14 days of everything (core/freeType.js):
// the question asked when they end, and what a read-only part of the app says.
// Nothing here calls these "types": name the things (Savannah, Dec 2026).
// The "Go Premium" label is PLANS_PAGE.goPremium.plain.
import { RATE_PROMPT } from './ratePrompt.js';

export const FREE_PLAN = {
  // The four things a person can keep, as the question and the notes name them.
  names: {
    screen: 'Movies and TV',
    books: 'Books and audiobooks',
    games: 'Games',
    anime: 'Anime and manga',
  },

  // Said when a save is refused, and on a page whose controls are hidden.
  // readOnly.screen is also what a refused import or account pull answers
  // (supabase/functions/_shared/freeTypeGuard.ts carries the same sentence).
  readOnly: {
    screen: 'Movies and TV are read-only on your free plan. Go Premium to track them again.',
    books: 'Books and audiobooks are read-only on your free plan. Go Premium to track them again.',
    games: 'Games are read-only on your free plan. Go Premium to track them again.',
    anime: 'Anime and manga are read-only on your free plan. Go Premium to track them again.',
    any: 'This is read-only on your free plan. Go Premium to track everything.',
  },

  // Asked before a movie or show is removed by an account that cannot add it
  // back (undo.js setRemovalAsker). The buttons are COMMON.remove and
  // COMMON.cancel.
  removeAsk: {
    title: 'Are you sure?',
    message: "You can't add movies or TV back on your free plan. Go Premium to track them again.",
  },

  choice: {
    title: 'Your 14 days of everything are up',
    body: 'Go Premium to keep tracking everything. Or pick one to keep tracking for free.',
    // Where the phone may not link out to purchase (usePremiumCheckout: outside
    // the US storefront) the question is only the pick.
    bodyPickOnly: 'Pick one to keep tracking for free.',
    kept: 'Everything you saved stays in your library.',
    // The question can be put away. The default it leaves is the database's (free_type_default).
    skip: RATE_PROMPT.dismiss,
    skipNote: 'If you skip this, movies and TV stay free.',
    pickHeading: 'Keep one for free',
    // Only that it is possible. How often is said in Settings, when they go
    // to change it (Savannah, 13 Dec 2026: the question should not invite it).
    changeLater: 'You can change this later in Settings.',
    confirm: (name) => `Keep ${name}`,
    saving: 'Saving',
    failed: "Couldn't save. Try again.",
    taken: (name) => `You already chose ${name}.`,
  },

  // The row in Settings for a free account that has picked, and the dialog
  // its Change button opens. `date` is planDate() of FreePlan.canChangeAt.
  settings: {
    label: 'Free plan',
    keeps: (name) => `You track ${name} for free.`,
    change: 'Change',
    changeFrom: (date) => `You can change this from ${date}.`,
    changeTitle: 'Change what you track for free',
    changeBody: (name) => `${name} will become read-only. Everything you saved stays in your library.`,
    changeAgain: 'You can change again in 30 days.',
    tooSoon: "You can't change this yet. Try again later.",
  },
};
