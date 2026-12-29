// The news shelf on Home. Shared by web and iPhone.
//
// A post's headline is the publication's own and is never reworded here: these
// are only the words Plot puts around it.

export const NEWS = {
  title: 'In the news',
  sub: 'Daily entertainment headlines',
  // The link on a post, beside an arrow that points out of Plot (Savannah, 29 Dec
  // 2026: the publication's name is already over the headline). Not the "Read"
  // of a finished book in onboardingFlow: this one is an instruction.
  read: 'Read',
  // What a screen reader says for the link, and for the share button.
  opens: (headline, source) => `${headline}. Opens the story at ${source}.`,
  share: (headline) => `Share the story: ${headline}`,
  // The bookmark on a post. A story goes to the reading list, never the
  // watchlist (Savannah, 29 Dec 2026).
  save: (headline) => `Save to your reading list: ${headline}`,
  unsave: (headline) => `Remove from your reading list: ${headline}`,
  // The shelf of saved stories on the profile.
  readingList: {
    title: 'Reading list',
    /** @param {number} n */
    sub: (n) => (n === 1 ? '1 story' : `${n} stories`),
  },
};
