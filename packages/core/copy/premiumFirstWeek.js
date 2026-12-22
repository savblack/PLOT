// "Your first week of Premium": the checklist on Home after an upgrade
// (@plot/core/premiumFirstWeek.js). Shared with mobile.

// Said on the checklist step and on Home's card, so it is written once.
const SMART_LIST_SUB = 'Set a few rules and it fills itself.';

export const PREMIUM_FIRST_WEEK = {
  title: 'Your first week of Premium',
  count: (done, total) => `${done} of ${total}`,
  progressLabel: (done, total) => `${done} of ${total} done`,
  expand: 'Expand your first week of Premium',
  collapse: 'Collapse your first week of Premium',
  done: 'Done',
  notDone: 'Not done',
  ready: 'You have tried it all',
  readyBody: 'Everything in Premium is yours. Enjoy the show.',
  nice: 'Nice',

  // ── Home's top card (22 Dec 2026, @plot/core/homeTopCards.js) ──
  // Three things Premium unlocks, each a row that opens it. No price here:
  // the person has already paid. The smart list row's title is
  // steps.smartList.title below, read from there.
  card: {
    title: 'Welcome to Premium',
    sub: 'Thanks for joining. Here are three things to try this week.',
    steps: {
      theme: { title: 'Pick a theme', sub: 'Change how Plot looks.' },
      appIcon: { title: 'Choose an app icon', sub: 'Pick the one you want on your Home Screen.' },
      smartList: { sub: SMART_LIST_SUB },
    },
  },

  // Each step's title is the one thing to do; the line under it is what the
  // person gets for doing it. A title that only names the benefit ("Never
  // miss their next release") left people not knowing what to press.
  steps: {
    theme: { title: 'Pick a favorite theme', sub: 'Make Plot look like yours.', doneSub: 'Your theme is on', cta: 'Pick a theme' },
    people: { title: 'Follow a favorite actor or director', sub: 'Never miss their next release.', doneSub: (n) => `Following ${n} ${n === 1 ? 'person' : 'people'}`, cta: 'Find people' },
    calendar: { title: 'Subscribe to your calendar', sub: 'See release dates where you plan.', doneSub: 'Your calendar is subscribed', cta: 'Subscribe' },
    smartList: { title: 'Make a smart list', sub: SMART_LIST_SUB, doneSub: (n) => `${n} smart ${n === 1 ? 'list' : 'lists'}`, cta: 'Make a list' },
  },
};
