// The small hints on Home that point at something Plot can do (appHints.js
// decides which one shows). One at a time, each with one action and a way to
// put it away. Shared by web and iPhone. Plain and warm; media is named, never
// called a "type".

import { COMMON } from './common.js';

export const APP_HINTS = {
  // What a screen reader hears for the card as a whole.
  label: 'A tip for using Plot',
  // The X on the card. `title` is the hint's own title.
  dismiss: (title) => `${COMMON.dismiss}: ${title}`,

  hints: {
    'make-plot-yours': {
      title: 'Make Plot yours',
      body: 'Every theme is yours to try for your first 14 days.',
      action: 'Choose a theme',
    },
    search: {
      title: 'Find anything in one place',
      body: 'Search any movie, show or person to see where it is streaming.',
      action: 'Search',
    },
    // iPhone only: typing a sentence into search is the on-device Describe
    // search (describeSearch.js), which web does not have.
    'describe-search': {
      title: 'Describe it, Plot finds it',
      body: '\u201CA feel-good movie for a rainy night\u201D or \u201Csomething funny and cozy.\u201D Let Plot figure it out for you.',
      action: 'Try it',
    },
    import: {
      title: 'Bring your history with you',
      body: 'Import what you have watched from Letterboxd, Trakt and more.',
      action: COMMON.import,
    },
    rate: {
      title: 'Rate something you finished',
      body: (title) => `How was ${title}? Ratings help For You pick better.`,
      action: 'Rate it',
    },
    library: {
      title: 'Add a book or game',
      body: 'Plot keeps track of what you read and play, too.',
      action: 'Find one',
    },
    reminders: {
      title: 'Never miss a new episode',
      body: 'Turn on reminders for the shows you are watching.',
      action: 'Turn on reminders',
    },
  },

  // Settings: the note on the appearance row while every theme is open.
  tryThemes: 'Try themes, open for your first 14 days',
};
