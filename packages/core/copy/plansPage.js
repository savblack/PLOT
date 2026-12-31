// Shared plan preview for web and mobile. Planned features are never shown as live entitlements.
// Pricing is US$3/month or US$24/year, taxes included.
//
// Two ways in, and the wording follows which one is on (docs/ops/free-plan-switch-on.md):
// - The 14 days of everything (core/freeType.js): every account starts with them, then it is
//   Premium or one thing kept for free. A first subscription started inside them is not charged
//   until they end (Savannah, 31 Dec 2026): checkout takes the card and waits out the days still
//   left. With none left, or for someone who has subscribed before, the charge is immediate.
//   A signed-out visitor is told the 14 days, because there is no billing read to say otherwise;
//   the dated promise (premium.freeDaysNote, assurancesFreeDays, upgradeSheet.afterFreeDays) is
//   drawn only for an account both reads say is owed it (core/billing.js firstChargeWaitsUntil).
// - The 7-day card trial at checkout, while that rule is off. Every string that names the 7 days
//   (goPremium.trial, startTrialAction, premium.trialNote, assurances, settings exploreHint,
//   upgradeSheet.trialTitle, afterTrial and the trialAfter* reasons) is drawn only for an account
//   whose billing read says it can still have that trial. Keep it that way: do not put the 7 days
//   in a string everyone sees.
// Stripe Managed Payments shows the price in local currency at checkout. $24/year is exactly
// four months free against monthly. On web the Upgrade button starts Stripe checkout when
// billing-availability says checkout is open. When it is closed, that button is a waitlist
// mailto instead of a failed checkout; mobile's Upgrade does the same. There is no
// in-app purchase and there will not be one (PLO-526, decided): Premium is bought
// on the web, and mobile's Upgrade opens that web checkout in the browser, only
// where Apple allows a link out (purchaseLinkOut.js).
// The 7-day trial is requested by the stripe-billing checkout, not set on the Stripe Price. It is for
// new subscribers only. Do not put Stripe price IDs in this file.

const FREE_ANSWER = 'Free stays free. Every account starts with 14 days of everything. After that you keep tracking one for free: movies and TV, books and audiobooks, games, or anime and manga. The rest becomes read-only, nothing you saved is removed, and you can change your pick once every 30 days. Free also includes your watchlist, private watchlist notes, five lists including smart lists, your viewing stats, and More like this on a title. Free does not include personally tailored recommendations.';

/** Premium's second idea: every way to make Plot look like yours (see premiumCard). */
export const MAKE_IT_YOURS = {
  title: 'Make Plot yours',
  line: 'Every theme in light and dark, your own app icon, and your lists pinned to the top of Home',
  // One line, for the plan summaries (Settings, the iPhone paywall).
  short: 'Make Plot yours: every theme, your app icon and pinned shelves',
  // The iPhone paywall's line also names custom artwork: the iPhone title page
  // has the picker, web's title page does not yet, so the shared line leaves it out.
  shortIphone: 'Make Plot yours: every theme, your app icon, your own posters and backdrops, and pinned shelves',
};

/** Following actors and directors (back on 23 Dec 2026, Premium): one name for it everywhere it is sold. */
export const FOLLOW_PEOPLE = {
  title: 'Follow actors and directors',
  line: 'See in Notifications when they have a new film or series announced or out',
};

export const PLANS_PAGE = {
  back: 'Back',
  backToApp: 'Back to Plot',
  // Sans, uppercased by .plans-eyebrow: not the Gabarito wordmark, so it is prose casing.
  eyebrow: 'Plot Premium',
  // Every media, not only watching (Savannah, 24 Dec 2026; the share picture says the same).
  title: 'Everything you watch, read, play and listen to.',
  lede: 'A movie for tonight, the next episode or anime, a book to finish, a game to pick back up. All in one place.',
  pendingValidation: 'Pending validation',
  limited: 'Limited',
  previewAction: 'Explore Premium',
  // The signed-in link in Settings and the side-nav chip (core/goPremiumLink.js).
  // The trial line is only for someone who has never subscribed, and never on
  // the chip: the side nav stays clean (Savannah, 12 Nov).
  goPremium: {
    trial: 'Go Premium · 7 days free',
    plain: 'Go Premium',
    chip: 'Go Premium',
  },
  upgradeAction: 'Upgrade to Premium',
  // The same button for someone who has never subscribed, so the 7-day trial
  // applies to them (trialEligible in core/billing.js).
  startTrialAction: 'Start free trial',
  // Shown on web when checkout could not start for a reason other than "not open" or a 503.
  checkoutMessage: 'We couldn’t start checkout. Please try again in a moment.',
  // Closed checkout. The plans page and upgrade sheet show this instead of calling Stripe.
  checkoutClosed: 'Checkout isn’t open yet.',
  checkoutClosedDetail: 'When checkout opens, Premium is US$3/month or US$24/year, taxes included. Cancel anytime.',
  checkoutClosedAnswer: 'Not yet. Checkout isn’t open yet. When it opens, Premium is US$3/month or US$24/year, taxes included. Join the waitlist and we’ll email you.',
  waitlistAction: 'Join the waitlist',
  waitlistSubject: 'Plot Premium waitlist',
  waitlistHint: 'We’ll email you when checkout opens.',
  // Price config or a billing-account lookup failed. Not the same as a closed launch switch.
  checkoutUnavailable: 'Checkout isn’t available right now. Please try again later.',
  free: {
    name: 'Free',
    price: '$0',
    perpetual: 'forever',
    planNote: 'Free plan, always',
    status: 'Available now',
    tagline: 'Keep tracking the one you care about most.',
    yourCurrentPlan: 'Your current plan',
    // In their 14 days of everything: Free is where they land afterwards unless they subscribe.
    afterTrial: (date) => (date ? `Your plan after ${date}` : 'Your plan after your 14 days'),
    includedWithPremium: 'Included with Premium',
    getStartedFree: 'Get started free',
  },
  premium: {
    name: 'Premium',
    price: '$3',
    annualMonthlyPrice: '$2',
    period: '/month',
    // Compact label.
    priceSummary: '$3/month or $24/year',
    priceTerms: '$24 a year or $3 a month, taxes included',
    trialNote: '7-day free trial for new subscribers. You won’t be charged until 7 days after you start. Cancel during the trial and you pay $0.',
    // Beside the price for a signed-out visitor. A new account that goes
    // Premium gives a card at checkout and is charged when its 14 days end.
    startNote: 'Every new account starts with 14 days of everything. Go Premium during them and you won’t be charged until they end. Cancel before then and you pay $0.',
    // The same place for a signed-in account still inside its 14 days that has
    // never subscribed (firstChargeWaitsUntil). `date` is planDate(): "January 15".
    freeDaysNote: (date) => (date
      ? `Go Premium now and you won’t be charged until your 14 days end on ${date}. Cancel before then and you pay $0.`
      : 'Go Premium now and you won’t be charged until your 14 days end. Cancel before then and you pay $0.'),
    // And for a signed-in account with no free days to wait out: the 14 days
    // are over, or it has subscribed before.
    chargedNowNote: 'Premium is charged when you subscribe. Cancel anytime.',
    monthlyBilled: 'US$3 billed monthly · taxes included',
    annualBilled: 'US$24 billed yearly · taxes included',
    // Under the billed line. Stripe Managed Payments always shows checkout in
    // the buyer's local currency (A$ in Australia, say); Savannah kept that on
    // 26 Dec 2026. The FAQ and fine print say the same at more length.
    localCurrency: 'Checkout shows this in your local currency.',
    availability: 'Premium is available now.',
    manageSubscription: 'Manage subscription',
    // In their 14 days of everything, above the button that subscribes.
    trialOn: (date) => (date ? `On for you until ${date}` : 'On for your 14 days'),
    opening: 'Opening…',
  },
  billing: {
    label: 'Billing period',
    monthly: 'Monthly',
    annual: 'Annual',
    annualBadge: '4 months free',
  },
  // Plan cards. `icon` keys map to the web page's icon set.
  freeIntro: '14 days of everything',
  freeCard: [
    { icon: 'track', label: 'Movies and TV, books and audiobooks, games, or anime and manga', note: 'Pick the one you keep tracking. The rest stays in your library, read-only' },
    { icon: 'rate', label: 'Ratings, reviews and private notes', note: 'Remember why you saved something' },
    { icon: 'lists', label: 'Up to five lists including smart lists' },
    { icon: 'discover', label: 'Where to watch and More like this' },
    { icon: 'stats', label: 'Your viewing stats', note: 'Including the titles behind each stat' },
  ],
  premiumIntro: 'Everything in Free, plus:',
  // Premium reads as two ideas (Savannah, 22 Dec 2026): all your media
  // together first, then one "Make Plot yours" benefit for every way to make
  // Plot look like yours. Lists and the calendar feed follow as short lines.
  // MAKE_IT_YOURS names only what works for a Premium account on both apps
  // today: themes (web and iPhone), the app icon (iPhone has one; nothing to
  // pick on the web) and pinned shelves on Home (both). Custom artwork is not
  // in it yet: the web title page has no way to pick it. Customize Home's
  // shelf order is free, so it is not sold here either.
  get premiumCard() {
    return [
      { icon: 'track', label: 'Track everything together', note: 'Movies and TV, books, audiobooks, games, anime and manga' },
      { icon: 'customise', label: MAKE_IT_YOURS.title, note: MAKE_IT_YOURS.line },
      { icon: 'people', label: FOLLOW_PEOPLE.title, note: FOLLOW_PEOPLE.line },
      { icon: 'lists', label: 'Unlimited lists', note: 'Make more than five regular or smart lists' },
      { icon: 'calendar', label: 'Live calendar subscription', note: 'Upcoming releases, kept up to date in your calendar app' },
    ];
  },
  assurances: [
    '7-day free trial for new subscribers',
    'You won’t be charged until 7 days after you start',
    'Cancel during the trial and you pay $0',
    'Nothing you save is ever removed',
  ],
  // The same list for a signed-out visitor. Its last line is taken from the
  // list above (ASSURANCES_WITHOUT_CARD_TRIAL).
  assurancesStart: [
    '14 days of everything for every new account',
    'Go Premium during them and pay nothing until they end',
    'Cancel Premium anytime',
  ],
  // For an account whose first charge waits for the end of its 14 days.
  assurancesFreeDays: [
    'You won’t be charged until your 14 days end',
    'Cancel before then and you pay $0',
  ],
  // For a signed-in account that is charged at once.
  assurancesChargedNow: [
    'Cancel Premium anytime',
  ],
  // In-app upgrade sheet, opened where a Free limit is hit. Each reason names the
  // Premium feature that lifts that limit. `also` picks premiumCard rows by icon;
  // the mobile sheet lists them, the web sheet no longer does. Never 'pick':
  // that row is only there on iPhone.
  upgradeSheet: {
    compare: 'Compare every feature',
    alsoIn: 'Also in Premium',
    // The web sheet, redesigned 11 Nov 2026 (Savannah's pick "A2"): the free
    // trial is the headline and the button, the feature that was tapped is the
    // supporting sentence, and each plan is one row with its real price. A
    // returning subscriber gets no trial, so their sheet leads with the feature
    // and the price line drops the "Then". Mobile shows the same sheet since 13 Nov.
    trialTitle: 'Try Premium free for 7 days.',
    seeAll: 'See everything in Premium',
    planLabel: 'Plan',
    yearlyPrice: '$24 a year',
    monthlyPrice: '$3 a month',
    // The same "$24" as the plan rows above them, so one sheet writes the price one way.
    afterTrial: { yearly: 'Then $24 a year, taxes included. Cancel anytime.', monthly: 'Then $3 a month, taxes included. Cancel anytime.' },
    price: { yearly: '$24 a year, taxes included. Cancel anytime.', monthly: '$3 a month, taxes included. Cancel anytime.' },
    // The same line for an account whose first charge waits for the end of its
    // 14 days (firstChargeWaitsUntil). `date` is planDate(): "January 15".
    afterFreeDays: (date) => ({
      yearly: `No charge until your 14 days end${date ? ` on ${date}` : ''}. Then $24 a year, taxes included. Cancel anytime.`,
      monthly: `No charge until your 14 days end${date ? ` on ${date}` : ''}. Then $3 a month, taxes included. Cancel anytime.`,
    }),
    // Cut on 2 Dec 2026 and no longer sold here: people alerts, whole-season
    // alerts and automatic imports. A reason with no copy opens no sheet
    // (upgradeSheetContent returns null). Themes, pins and artwork came back
    // on 21 Dec 2026 with CUSTOM_LOOKS_ENABLED, with their pre-cut wording.
    reasons: {
      // Opened from the Settings theme picker. A picture of the family, never applied.
      themes: {
        context: () => 'Themes are part of Premium',
        title: 'Give Plot a new look.',
        body: 'Premium adds themes, each in light and dark with its own accent. The default look stays free in light, dark and system.',
        also: ['track', 'lists'],
      },
      // Opened from Customize Home when a Free viewer tries to pin a shelf.
      pins: {
        context: () => 'Pinned shelves are part of Premium',
        title: 'Put what you care about first.',
        body: 'Pin your watchlist or a list to the top of Home. Your shelves and their order stay free.',
        also: ['track', 'lists'],
      },
      // "Customize artwork" on a title, for a Free viewer.
      artwork: {
        context: () => 'Custom artwork is part of Premium',
        title: 'Choose the artwork you like best.',
        body: 'Pick the poster and backdrop for any title. Your choice shows wherever that title appears for you.',
        also: ['track', 'lists'],
      },
      // The Follow button on a person's page, for a Free viewer (back on 23 Dec 2026).
      alerts: {
        context: () => 'Following people is part of Premium',
        title: 'Follow the people you love watching.',
        body: `${FOLLOW_PEOPLE.line}.`,
        also: ['track', 'lists'],
      },
      // The Simkl source in Settings, for a Free viewer (26 Dec 2026). Simkl
      // only: automatic Plex and Trakt imports stay cut ('autoImport').
      simklAutoSync: {
        context: () => 'Automatic sync is part of Premium',
        title: 'Let Plot keep up with Simkl.',
        body: 'Premium checks Simkl when you open Plot and brings in new watches by itself. Sync now stays free.',
        also: ['track', 'lists'],
      },
      // Not a limit: the one-time trial prompt (packages/core/premiumTrialPrompt.js),
      // shown once right after onboarding or a Trakt import. The web sheet leads
      // with trialTitle and puts `title` in bold under it, on web and mobile.
      trialAfterOnboarding: {
        context: () => "You're all set up",
        title: "Get even more out of Plot.",
        body: "Premium adds unlimited lists and a live calendar subscription. Cancel before the 7 days are up and you pay nothing.",
        also: ["lists", "track"],
      },
      trialAfterTraktImport: {
        context: () => 'Your Trakt history is in',
        title: 'Now make the most of it.',
        body: 'Premium adds unlimited lists and a live calendar subscription. Cancel before the 7 days are up and you pay nothing.',
        also: ['lists', 'track'],
      },
      trialAfterValue: {
        context: () => 'Your library is taking shape',
        title: 'Want more from Plot? Try Premium free for 7 days.',
        body: 'Premium adds unlimited lists and a live calendar subscription. Cancel before the 7 days are up and you pay nothing.',
        also: ['lists', 'track'],
      },
      lists: {
        context: (cap) => `You’ve used all ${cap} free lists`,
        title: "Make a list for every kind of night.",
        body: "Premium brings unlimited custom lists, including smart lists. The lists you have now stay exactly as they are.",
        also: ["track", "calendar"],
      },
      // A pick in For You or on Home that the free plan does not keep (a book
      // for someone who kept Movies and TV, say). Shown from its Premium lock.
      allMedia: {
        context: () => 'Your free plan keeps one',
        title: 'Track all your media together.',
        body: 'Premium tracks everything you watch, read and play in one place: movies and TV, books and audiobooks, games, and anime and manga. Nothing you saved is ever removed.',
        also: ['lists', 'calendar'],
      },
      smartLists: {
        context: () => 'You’ve used all five free lists',
        title: 'Lists that fill themselves.',
        body: 'Save a few rules, like thrillers under two hours on your services, and the list fills itself. Each time you open it, it looks again for popular titles that fit.',
        // B5: shown when a Free viewer built rules and pressed Create.
        kept: 'Your rules are saved. Free up a list or upgrade to create another.',
        also: ['track', 'calendar'],
      },
      // The reasons below were added with the design audit (pick 3.2 A): every
      // Premium gate opens this one sheet. Each used to go somewhere different:
      // straight to the plans page with no explanation, through a confirm box,
      // or to a one-off card.
      // Subscribe to calendar, from a title's Add to calendar menu or Settings.
      calendarFeed: {
        context: () => 'A live calendar feed is part of Premium',
        title: 'Your releases, in your own calendar.',
        body: 'Add it once and a private link keeps upcoming releases up to date in your calendar app. The one-time snapshot stays free.',
        also: ['track', 'lists'],
      },
    },
  },
  // Every cell is true (tick), false (dash) or a short value. `tag` is an optional note after the label.
  comparison: {
    title: 'Compare every feature',
    filter: 'Show only what Premium adds',
    featureHeader: 'Feature',
    freeHeader: 'Free',
    premiumHeader: 'Premium',
    included: 'Included',
    notIncluded: 'Not included',
    get groups() { return [
      { title: 'Choosing what to watch', rows: [
        { label: 'Discovery, search and where to watch', free: true, premium: true },
        { label: 'More like this', free: true, premium: true },
      ] },
      { title: 'Keeping track', rows: [
        { label: 'Movies and TV, books and audiobooks, games, anime and manga', free: 'Keep one', premium: 'All', tag: 'After 14 days of everything' },
        { label: 'Watchlist, ratings, reviews and private notes', free: true, premium: true },
        { label: 'Viewing stats', free: true, premium: true },
        { label: 'Import history from your other apps', free: true, premium: true },
      ] },
      { title: 'Lists', rows: [
        { label: 'Custom lists', free: '5', premium: 'Unlimited' },
        { label: 'Smart lists', free: true, premium: true },
      ] },
      { title: 'Staying up to date', rows: [
        { label: 'Release calendar', free: true, premium: true },
        { label: 'New episode notifications', free: true, premium: true, tag: 'In the app' },
        { label: 'Live calendar subscription', free: false, premium: true },
        { label: FOLLOW_PEOPLE.title, free: false, premium: true, tag: 'In the app' },
        { label: 'Streaming alerts for your watchlist', free: true, premium: true, tag: 'In the app' },
      ] },
      { title: MAKE_IT_YOURS.title, rows: [
        { label: 'Themes', free: 'Default, light and dark', premium: 'Every theme' },
        { label: 'App icon', free: 'Default', premium: 'Your choice', tag: 'iPhone' },
        { label: 'Pinned shelves on Home', free: false, premium: true },
        { label: 'Reorder and hide Home shelves', free: true, premium: true },
      ] },
    ]; },
  },
  freeFeatures: [
    { id: 'tracking', label: 'Movie and TV tracking, watch history and episode progress' },
    { id: 'watchlist', label: 'Watchlist, ratings and reviews' },
    { id: 'notes', label: 'Private watchlist notes',
      description: 'Keep a private reminder of why you saved a title, separate from your reviews.' },
    { id: 'customLists', label: 'Up to five lists including smart lists',
      description: 'Create up to five lists including smart lists for free.' },
    { id: 'discovery', label: 'Discovery, search, where to watch, and More like this',
      description: 'See what’s trending, search titles, and see similar titles on a title page. Plot does not offer personally tailored recommendations.' },
    { id: 'statistics', label: 'Your viewing stats',
      description: 'See your year in numbers, and open any stat on your History page to see the titles behind it.' },
    { id: 'calendar', label: 'In-app release calendar and downloadable calendar snapshot' },
    { id: 'episodeAlerts', label: 'New episode notifications',
      description: 'See a notification in the app when a new episode of a show you follow comes out.' },
    { id: 'streamingAlerts', label: 'Streaming alerts for your watchlist',
      description: 'See a notification in the app when a film on your watchlist lands on one of your services, or becomes free to watch. Mute a film, or turn them all off, any time.' },
    { id: 'imports', label: 'Manual imports and data exports',
      description: 'Import watch history yourself and export your data.' },
  ],
  customLists: (cap) => `Currently up to ${cap} custom lists`,
  get premiumFeatures() { return [
    { id: 'unlimitedLists', label: 'Unlimited custom lists', highlight: true,
      description: 'A list for every mood, theme and movie marathon, with no limit on how many you create.' },
    { id: 'calendarSubscription', label: 'Live calendar subscription', live: true,
      description: 'Keep upcoming releases updated in your calendar app automatically.' },
    { id: 'followPeople', label: FOLLOW_PEOPLE.title, live: true,
      description: `${FOLLOW_PEOPLE.line}. Unfollow anyone from People you follow in Settings.` },
    { id: 'makeItYours', label: MAKE_IT_YOURS.title, live: true,
      description: `${MAKE_IT_YOURS.line}. The default look stays free in light, dark and system, and so does putting Home's shelves in your order.` },
  ]; },
  // The first line is what Premium is for: every kind of media, tracked in one place.
  get planSummary() {
    return ['All your media together', MAKE_IT_YOURS.short, FOLLOW_PEOPLE.title, 'Unlimited lists', 'Live calendar subscription'];
  },
  // The same list on the iPhone paywall, with custom artwork (see MAKE_IT_YOURS.shortIphone).
  get planSummaryIphone() {
    return ['All your media together', MAKE_IT_YOURS.shortIphone, FOLLOW_PEOPLE.title, 'Unlimited lists', 'Live calendar subscription'];
  },
  requests: {
    title: 'What would make Premium worth it for you?',
    description: 'Tell us what you’d love to see included.',
    action: 'Suggest a Premium feature',
    hint: 'Opens your email app.',
    subject: 'Plot Premium feature request',
  },
  faqTitle: 'Before you ask',
  get faqs() { return [
    // `closed` swaps the answer for checkoutClosedAnswer while checkout is shut.
    { q: 'Can I upgrade now?', closed: true, a: 'Yes. Choose Monthly or Annual, then Upgrade to Premium. Premium is US$3/month or US$24/year, taxes included. Cancel anytime and keep Premium until the end of the period you’ve paid for.' },
    { q: 'What happens to Free?', a: FREE_ANSWER },
    { q: 'How many lists are included in Free?', a: 'Free includes up to five lists including smart lists.' },
    { q: 'Can I get a refund?', a: 'Not happy? Ask within 30 days of a payment for a full refund: email support@theplot.tv. iPhone purchases follow Apple’s refund rules. Cancel anytime and keep Premium until the end of the period you’ve paid for. Your rights under consumer law are not affected, including the Australian Consumer Law and, in the EU and UK, the right to cancel a new subscription within 14 days where it applies.' },
    { q: 'What currency will I pay in?', a: 'Prices are in US dollars and include tax. At checkout, Stripe shows the price in your local currency, so you see the exact amount before you pay.' },
    { q: 'Are these alerts available now?', a: 'Live calendar subscription is available with Plot Premium. A private link keeps upcoming releases updated in your calendar app. Following actors and directors is part of Premium too: when someone you follow has a new film or series announced or out, it shows in Notifications. New episode notifications are free and arrive in the app. Streaming alerts for films on your watchlist are free and arrive in the app.' },
  ]; },
  fineprint: 'Prices in US dollars, taxes included. Every new account starts with 14 days of everything. Go Premium during them and you are not charged until they end. At checkout, Stripe shows the price in your local currency. Payments are processed securely by Stripe. Need a hand? support@theplot.tv',
  terms: 'Terms',
  privacy: 'Privacy',
};

// The lines of `assurances` that do not name the 7-day trial close every
// other list, so no line is typed twice.
const ASSURANCES_KEPT = PLANS_PAGE.assurances.filter(line => !/trial|7 days/i.test(line));

/** The assurance lines for a signed-out visitor, who has no billing read. */
export const ASSURANCES_WITHOUT_CARD_TRIAL = [...PLANS_PAGE.assurancesStart, ...ASSURANCES_KEPT];

/** For an account whose first charge waits for the end of its 14 days (core/billing.js firstChargeWaitsUntil). */
export const ASSURANCES_FREE_DAYS = [...PLANS_PAGE.assurancesFreeDays, ...ASSURANCES_KEPT];

/** For a signed-in account charged at once: its 14 days are over, or it has subscribed before. */
export const ASSURANCES_CHARGED_NOW = [...PLANS_PAGE.assurancesChargedNow, ...ASSURANCES_KEPT];
