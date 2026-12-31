// Reference-only copy catalog for apps/website/pricing.html. Not imported by
// the HTML — see copy/common.js for how this catalog is used.
//
// Note: the page's CSS also styles .tmony (testimonials) and .social-stats
// blocks, but neither has any actual markup/content in pricing.html today —
// nothing to catalog there.

export const PLANS_PAGE = {
  meta: {
    title: 'Pricing · Plot is free. Premium is $3/mo or $2/mo yearly',
    description: 'Plot is free to use, forever. Premium is $3 a month, or $2 a month paid yearly ($24). Every account starts with 14 days of everything.',
    ogDescription: 'Free to use, forever. Premium is $3 a month, or $2 a month paid yearly ($24). Every account starts with 14 days of everything.',
  },

  hero: {
    pageLabel: 'Plans',
    h1: 'Free forever. Premium when you want more.',
    lede: 'Free keeps track. Premium keeps all your media together. Every account starts with 14 days of everything.',
  },

  billingToggle: {
    monthly: 'Monthly',
    annual: 'Annual',
    saveBadge: '4 months free', // hardcoded in HTML; $24/yr against $3/mo
  },

  freePlan: {
    name: 'Free',
    amount: '$0',
    per: 'forever',
    tagline: 'Everything you need to organize your watching.',
    features: [
      'Track movies and TV, books and audiobooks, games, or anime and manga',
      'Watchlist, history & release calendar',
      'Discover feed + Top 10 charts',
      'Up to 5 custom lists',
      'Your viewing stats',
      'Import from Letterboxd, Trakt, Netflix or TMDB',
    ],
    cta: 'Start tracking',
  },

  premiumPlan: {
    name: 'Premium',
    // Amount/billed line are recalculated by JS when the billing toggle
    // changes; these are the initial (annual) values rendered in the HTML.
    amount: '$2',
    per: '/mo',
    billed: 'Billed $24 once a year instead of $36',
    billedMonthly: 'Billed monthly. Cancel anytime.',
    // Under the billed line. Stripe Managed Payments always shows checkout in local currency.
    localCurrency: 'Checkout shows this in your local currency.',
    // A new account that goes Premium gives a card and is charged when its 14 days end (31 Dec 2026).
    freeDays: 'New to Plot? You won’t be charged until your first 14 days end.',
    trial: 'Cancel anytime and keep Premium until the end of the period you’ve paid for.',
    tagline: 'Everything in Free, plus:',
    features: [
      'Movies and TV, books, audiobooks, games, anime and manga together',
      // One grouped benefit (22 Dec 2026). Mirrors MAKE_IT_YOURS in packages/core/copy/plansPage.js.
      'Make Plot yours. Every theme in light and dark, your own app icon, and your lists pinned to the top of Home',
      'Unlimited lists',
      'Release dates in your calendar app',
    ],
    cta: 'Go Premium',
  },

  premiumStories: {
    h2: 'Everything you track. One place.',
    steps: [
      { label: 'All your media', h3: 'Keep every category.', body: 'Track movies and TV, books and audiobooks, games, anime and manga together after your first 14 days.' },
    ],
    cta: 'Go Premium',
    alsoLabel: 'Also in Premium',
    also: ['Make Plot yours: themes, app icon, pinned shelves', 'Unlimited lists', 'Release dates in your calendar app'],
  },

  comparison: {
    title: 'Compare plans',
    note: 'Nothing is deleted if you downgrade. Your lists stay exactly as they are.',
    columns: { feature: 'Feature', free: 'Free', premium: 'Premium' },
    rows: [
      { feature: 'Movies and TV, books and audiobooks, games, anime and manga', free: 'Keep one', premium: 'All' },
      { feature: 'Watchlist & watch history', free: true, premium: true },
      { feature: 'Upcoming release calendar', free: true, premium: true },
      { feature: 'Discover feed + Top 10 charts', free: true, premium: true },
      { feature: 'Search every movie & show', free: true, premium: true },
      { feature: 'Where to watch', free: true, premium: true },
      { feature: 'Viewing stats', free: true, premium: true },
      { feature: 'Custom lists', free: 'Up to 5', premium: 'Unlimited' },
      { feature: 'Smart lists', free: true, premium: true },
      { feature: 'Release dates in your calendar app', free: false, premium: true },
      // The "Make Plot yours" group.
      { feature: 'Themes', free: 'Default, light and dark', premium: 'Every theme' },
      { feature: 'App icon (iPhone)', free: 'Default', premium: 'Your choice' },
      { feature: 'Pinned shelves on Home', free: false, premium: true },
      { feature: 'Reorder and hide Home shelves', free: true, premium: true },
    ],
  },

  faq: {
    title: 'Questions',
    lede: 'Short answers. Anything else, email us.',
    groups: [
      {
        label: 'Plans',
        items: [
          { q: 'Is Free really free?', a: 'Yes. No credit card needed. Every account starts with 14 days of everything. After that you keep tracking one for free: movies and TV, books and audiobooks, games, or anime and manga. The rest becomes read-only, nothing you saved is removed, and you can change your pick once every 30 days. Up to five lists stay free for as long as you like.' },
          { q: 'What do I get with Premium?', a: 'Movies and TV, books, audiobooks, games, anime and manga tracked together, plus ways to make Plot yours (every theme, your own app icon and pinned shelves on Home), unlimited lists and release dates in your calendar app. The table above has the full list.' },
          { q: 'What happens to my lists if I downgrade?', a: 'Nothing is deleted. Your lists stay exactly as they are. You just can’t create new ones past the free limit until you upgrade again.' },
        ],
      },
      {
        label: 'Billing',
        items: [
          { q: 'How do the 14 days work?', a: 'Every account starts with 14 days of everything in Premium: movies and TV, books and audiobooks, games, and anime and manga together, plus every theme, pinned shelves, unlimited lists, following actors and directors, and the live calendar subscription. They start the day you sign up, or on January 1, 2027 if you joined before then. No credit card needed. Go Premium during them and you are not charged until they end. When they end, go Premium to keep it all, or pick one to keep for free. Nothing you made during the 14 days is deleted.' },
          { q: 'Can I switch between monthly and annual?', a: 'Yes, any time, from Manage subscription in Settings.' },
          { q: 'Can I cancel anytime?', a: 'Yes. Cancel from Manage subscription in Settings and keep Premium until the end of the period you’ve paid for.' },
          { q: 'Can I get a refund?', a: 'Not happy? Ask within 30 days of a payment for a full refund: email support@theplot.tv. iPhone purchases follow Apple’s refund rules. Cancel anytime and keep Premium until the end of the period you’ve paid for. Your rights under consumer law are not affected, including the Australian Consumer Law and, in the EU and UK, the right to cancel a new subscription within 14 days where it applies.' },
          { q: 'What currency am I charged in?', a: 'Prices are in US dollars and include tax. Checkout runs through Stripe, which shows your total in your local currency where it’s supported, so you see exactly what you’ll pay before you confirm.' },
          { q: 'How do you take payment?', a: 'Securely, through Stripe. Plot never sees or stores your card details.' },
          { q: 'Something else?', a: 'Email support@theplot.tv and a person will get back to you.' },
        ],
      },
    ],
  },

};
