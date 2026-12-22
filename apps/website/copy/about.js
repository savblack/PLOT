// Reference-only copy catalog for apps/website/about.html. Not imported by
// the HTML — see copy/common.js for how this catalog is used. Rebuilt from the
// page markup; links are kept as inline HTML the way the page renders them.
//
// Casing: "Plot" in running text (DM Sans); lowercase "plot" only where the
// page sets it in Gabarito (h1/h2, page meta, buttons, the closer), where it
// reads as the wordmark. The FAQ answers must match the FAQPage JSON-LD in the
// page head word for word.

export const ABOUT_PAGE = {
  meta: {
    title: "About Plot: the free movie & TV companion built by one person",
    description: "Plot is a free movie and TV companion built by a solo developer. Track what you watch, never miss a release, and pick what to watch tonight. Premium from $2 a month.",
  },
  pageLabel: "About",
  h1: "About Plot",
  pageMeta: "A letter from the founder.",
  lead: "For years my watchlist was a note on my phone, my reviews were texts to friends, and release dates were whatever I happened to remember. This worked, if you count forgetting half of it as working. So I built Plot. The note became a watchlist that knows when and where everything is streaming. The texts became reviews, character-capped by design. The remembering is now outsourced to a calendar that never forgets when the next episode drops.",
  sections: [
    {
      id: "why",
      heading: "Why I built Plot",
      paragraphs: [
        "You don't have to call yourself a cinephile to belong here. If you've ever rewatched the same show three times because nothing else felt right, you're the person I made this for.",
        "The apps that already exist are clunky, seemingly only ever in dark mode, and no fun to look at. Worse, they come with pressure: write the review, perform how you felt in the \"right\" way. If all you have to say about a movie is that it made you cry 14 separate times, firstly, shout out to my emotional baddies, and secondly, thanks for the heads up. That one's getting saved for when a good cry is needed.",
        "That's why Plot caps the characters in your reviews. Nobody delivers a measured critique the second the credits roll. You have a feeling, and that's what movies and TV are for. Rate it, say how it hit you, move on. Months later you'll scroll back and remember exactly who you were when you watched it. <strong>That's the whole product: the joy of watching, minus the performance of it.</strong>",
      ],
      pullQuote: "Sometimes the only review worth writing is \"I fucking loved that\", and then moving on.",
    },
    {
      id: "features",
      heading: "What Plot does",
      features: [
        {
          title: "Track everything you watch",
          detail: "Movies and TV in one timeline, with ratings and notes that stay yours.",
        },
        {
          title: "A watchlist with a memory",
          detail: "Save what a friend swore by. Plot shows where it's streaming when you finally get to it.",
        },
        {
          title: "A release calendar",
          detail: "Every episode, season and film you care about, in one place.",
        },
        {
          title: "What's On, daily",
          detail: "What's new and trending across the major streaming services, on one page. <a href=\"/whats-on\" data-cta=\"about-features\">Browse What's On</a>",
        },
      ],
      premiumNote: "Free to start. Moving from Letterboxd, Trakt, Netflix or TMDB? Bring your history with you, and confirm every entry before it's saved. Every account starts with 14 days of everything. Premium is $3 a month, or $2 a month paid yearly, and adds unlimited searches, a live calendar subscription and unlimited lists. <a href=\"/pricing\" data-cta=\"about-premium\">See what Premium adds</a>",
    },
    {
      id: "solo",
      heading: "Built by one person",
      paragraphs: [
        "Plot is built by one person, around a full-time job. There's no team, no investors, no ads and no corporate roadmap, so the only thing that keeps Plot running is people choosing Premium. That's deliberate: nobody can tell me to sell your data or bury the app in ads, because there's nobody to answer to but the people who use it. It's shaped almost entirely by feedback from the people who use it, which means you. Any note, good or bad, any feature request or bug you spot, lands in my inbox and usually ends up in the app. Send one from Settings, or email <a href=\"mailto:contact@theplot.tv\" data-cta=\"about-email\">contact@theplot.tv</a>.",
        "Plot is still early, so if you're using it now, you're an early user too, bugs and all. <strong>I don't take that kind of patience lightly, and it's already more than enough.</strong> If you ever want to do more, Plot is on <a href=\"https://ko-fi.com/J7P123TYGK\" target=\"_blank\" rel=\"noopener\" data-cta=\"about-kofi\">Ko-fi</a>. Thank you for reading this, and for considering Plot.",
      ],
    },
    {
      id: "glance",
      heading: "Plot, at a glance",
      facts: [
        {
          term: "What it is",
          detail: "Your whole watching life in one place. Reviews and notes for how it felt, a watchlist with a memory, a calendar for what's coming, and a guide to what's on.",
        },
        {
          term: "Who it's for",
          detail: "People who love movies and TV and don't need a word for it.",
        },
        {
          term: "What it costs",
          detail: "Nothing. Premium is $3 a month, or $2 a month paid yearly.",
        },
        {
          term: "Where it runs",
          detail: "Any browser, at <a href=\"https://app.theplot.tv\" data-cta=\"about-facts\">app.theplot.tv</a>. An iPhone app is coming.",
        },
      ],
      ctas: [
        {
          label: "Start tracking",
          href: "https://app.theplot.tv/signup",
        },
        {
          label: "See what Premium adds",
          href: "/pricing",
        },
      ],
    },
    {
      id: "faq",
      heading: "Questions people ask",
      faq: [
        {
          q: "Is Plot free?",
          a: "Yes. Every account starts with 14 days of everything. After that you keep tracking one for free: movies and TV, books and audiobooks, games, or anime and manga. The release calendar, What's On and up to 5 lists are free too. Premium lets you track everything together, adds unlimited lists and a live calendar subscription, and lets you describe what you want to watch as often as you like, for $3 a month, or $2 a month paid yearly.",
        },
        {
          q: "How is Plot different from Letterboxd, Trakt or IMDb?",
          a: "Plot covers movies and TV together, in one place, in daylight. Reviews are short on purpose, so you log a feeling instead of writing an essay. And Plot leans into what happens next: a release calendar, where to watch on every title, and a daily What's On page.",
        },
        {
          q: "Is there a Plot app for iPhone?",
          a: "Not yet. Plot runs in any browser at app.theplot.tv and works well on a phone. A native iPhone app is in progress, and you can ask to be notified on the <a href=\"/#app\" data-cta=\"about-faq\">home page</a>.",
        },
        {
          q: "Can I import my history from another app?",
          a: "Yes. Import your watch history from Letterboxd, Trakt, Netflix or TMDB exports in Settings. You confirm every entry before it's saved, your existing Plot ratings and notes stay untouched, and duplicates are skipped.",
        },
        {
          q: "Who owns my data?",
          a: "You do. Private notes are only ever visible to you. Plot doesn't sell your data and runs no ads. You can export everything, and the full detail is in the <a href=\"/privacy\" data-cta=\"about-faq\">privacy policy</a>.",
        },
      ],
    },
  ],
  closer: {
    headline: "Your movies. Your shows.<br>Your Plot.",
    ctas: [
      {
        label: "Start tracking",
        href: "https://app.theplot.tv/signup",
      },
      {
        label: "Log in",
        href: "https://app.theplot.tv/login",
      },
    ],
  },
  credits: {
    title: "Credits",
    items: [
      {
        name: "TMDB",
        notice: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
      },
      {
        name: "JustWatch",
        notice: "Where to watch data comes from JustWatch, through TMDB.",
      },
      {
        name: "TVmaze",
        notice: "Episode air dates use the TVmaze API.",
      },
      {
        name: "OMDb",
        notice: "Critic scores are retrieved through the OMDb API.",
      },
      {
        name: "IGDB",
        notice: "Game details and cover art come from IGDB.",
      },
      {
        name: "AniList",
        notice: "Anime and manga data from AniList.",
      },
      {
        name: "Open Library",
        notice: "Book details and covers come from Open Library.",
      },
    ],
  },
};
