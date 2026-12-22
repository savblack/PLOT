// Describe search: type what you feel like ("a funny movie under 2 hours") and
// get matches. iPhone only since 22 Dec 2026 (Savannah): the web app has
// one search, which is never limited and is never called this (a sentence
// typed there gets matches too, uncounted: core/searchMatches.js).
//
// One name for the limited thing, used wherever it shows: the count above the
// keyboard, the card when the day's allowance is used, and the Premium
// benefit. "Search" on its own always means the ordinary one, so nobody reads
// the allowance as a limit on finding a title by name.

import { getConfig } from '../config.js';

export const DESCRIBE_SEARCH = {
  name: 'Describe search',
  // The Premium benefit, drawn only where the feature is offered
  // (describeSearchOffered below; copy/plansPage.js).
  benefit: {
    label: 'Unlimited Describe search',
    note: 'Describe what you want to watch and get matches, with no daily limit',
    description: 'Type what you feel like, such as a funny movie under 2 hours, and get up to five matches. Free includes 5 Describe searches a day. Premium has no daily limit. Searching by title is always unlimited.',
  },
  // The comparison table's row: Free's cell, Premium's cell.
  free: (limit) => `${limit} a day`,
  premium: 'Unlimited',
  faq: {
    q: 'How does Describe search work?',
    a: 'In the bar on Home, type what you feel like: a mood, a length, a decade, where it streams, or a title you want more like. You get up to five matches. Free includes 5 Describe searches a day, and Premium has no daily limit. Searching by title is always unlimited.',
  },
  // One sentence added to "What happens to Free?".
  freeLine: ' Free also includes 5 Describe searches a day.',
};

/**
 * Whether this app has Describe search. The iPhone app says so at startup
 * (configure({ describeSearchOffered: true })); the web app does not, so its
 * Premium lists never name it.
 * @returns {boolean}
 */
export function describeSearchOffered() {
  return getConfig().describeSearchOffered === true;
}
