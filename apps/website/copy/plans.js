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
    lede: 'Free keeps track. Premium helps you decide what to watch next. Skip the endless scroll. Every account starts with 14 days of everything.',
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
      'Describe what you want to watch: 3 searches a day on the web, 5 on iPhone',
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
    trial: 'Cancel anytime and keep Premium until the end of the period you’ve paid for.',
    tagline: 'Everything in Free, plus:',
    features: [
      'Movies and TV, books, audiobooks, games, anime and manga together',
      'Describe what you want to watch, as often as you like',
      'Unlimited and smart lists',
      'Release dates in your calendar app',
      'Every theme, in light and dark, and your choice of app icon',
    ],
    cta: 'Go Premium',
  },

  // "Less deciding. More watching." — the typed search (it replaced Decide on
  // 22 Dec 2026) with a product visual beside it. Free gets 3 searches a day on
  // the web and 5 on iPhone; Premium has no daily limit.
  // The watch profile and themes stories went with the 2 Dec 2026 cuts, so
  // there is one step and no switcher. The smaller benefits sit in pills beneath.
  premiumStories: {
    h2: 'Less deciding. More watching.',
    steps: [
      { label: 'Describe it', h3: 'Say what you feel like. Get something to watch.', body: 'Type it the way you’d say it, like a funny movie under 2 hours. Plot reads how long you’ve got, your mood and where you watch, and hands you matches.' },
    ],
    cta: 'Go Premium',
    alsoLabel: 'Also in Premium',
    also: ['Unlimited and smart lists', 'Release dates in your calendar app', 'Every theme, in light and dark', 'Your choice of app icon'],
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
      { feature: 'Smart lists', free: false, premium: true },
      { feature: 'Release dates in your calendar app', free: false, premium: true },
      { feature: 'Themes', free: 'Default, light and dark', premium: 'Every theme' },
      { feature: 'App icons', free: 'Default', premium: 'Your choice' },
      { feature: 'Describe what you want to watch', free: '3 a day on web, 5 on iPhone', premium: 'Unlimited' },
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
          { q: 'What do I get with Premium?', a: 'Movies and TV, books, audiobooks, games, anime and manga tracked together, plus as many searches as you like when you describe what you want to watch (Free gets 3 a day on the web and 5 on iPhone), unlimited and smart lists, release dates in your calendar app, and every theme and app icon. The table above has the full list.' },
          { q: 'What happens to my lists if I downgrade?', a: 'Nothing is deleted. Your lists stay exactly as they are. You just can’t create new ones past the free limit until you upgrade again.' },
        ],
      },
      {
        label: 'Billing',
        items: [
          { q: 'How do the 14 days work?', a: 'Every account starts with 14 days of everything: movies and TV, books and audiobooks, games, and anime and manga. No credit card needed. When they end, go Premium to keep tracking everything, or pick one to keep for free.' },
          { q: 'Can I switch between monthly and annual?', a: 'Yes, any time, from Manage subscription in Settings.' },
          { q: 'Can I cancel anytime?', a: 'Yes. Cancel from Manage subscription in Settings and keep Premium until the end of the period you’ve paid for.' },
          { q: 'Can I get a refund?', a: 'Every account gets 14 days of everything before it has to choose, so Premium charges aren’t refundable and we don’t refund partial months or years. If you think you were charged by mistake, email support@theplot.tv within 14 days and we’ll look into it. Your consumer-law rights still apply.' },
          { q: 'What currency am I charged in?', a: 'Prices are in US dollars and include tax. Checkout runs through Stripe, which shows your total in your local currency where it’s supported, so you see exactly what you’ll pay before you confirm.' },
          { q: 'How do you take payment?', a: 'Securely, through Stripe. Plot never sees or stores your card details.' },
          { q: 'Something else?', a: 'Email support@theplot.tv and a person will get back to you.' },
        ],
      },
    ],
  },

};
