// Shared copy: used by the web app and mobile's app/(app)/settings.tsx.
// Lives in @plot/core/copy so the two platforms can't drift word by word;
// apps/web/src/copy/settingsView.js re-exports it so src/copy stays the single place
// the web app and the Storybook Content page look for copy.
import { IMPORT_VIEW } from './importView.js';
import { PLANS_PAGE } from './plansPage.js';
import { GUIDE_ENABLED, MEDIA_CATALOG_ENABLED } from '../features.js';

export const SETTINGS_VIEW = {
  page: {
    title: 'Settings',
    navigation: 'Settings sections',
    search: 'Find a setting…',
    noResults: 'No matching settings. Try another word.',
    sections: {
      account: { title: 'Profile & account', description: 'Your identity, appearance and email preferences.' },
      viewing: { title: 'Viewing', description: 'Shape what you see, and where you can watch it.' },
      connections: { title: 'Connections', description: 'Your sources and your calendar.' },
      billing: { title: 'Billing', description: 'Your plan, your subscription, and a little support.' },
      privacy: { title: 'Data & privacy', description: 'Control your visibility and take your data with you.' },
      help: { title: 'Help & about', description: 'Help with Plot, and the people behind the data.' },
    },
    emailPreferences: 'Email preferences',
    whereYouWatch: 'Where you watch',
    whatYouWatch: 'What you watch',
    regionLabel: 'Region',
    timezoneLabel: 'Timezone',
    privacyLabel: 'Profile visibility',
    resetData: 'Reset or delete data',
    editSetting: (name) => `Edit ${name}`,
    noneSelected: 'None selected',
    unnamedSelection: 'Unnamed selection',
    moreSelected: (count) => `+${count} more`,
    signOutTitle: 'Sign out of plot?',
    signOutMessage: 'You can sign back in whenever you like.',
    // The account card at the top of the settings column.
    planFree: 'Free plan',
    planPremium: 'Premium',
    viewProfile: 'View profile',
    noName: 'Your account',
  },
  billing: {
    freePlan: 'Your plan: Free',
    active: 'Active',
    intro: 'A movie that fits your evening. A new episode you won’t miss.',
    // Keep this list aligned with PLANS_PAGE.planSummary — SettingsBilling also
    // reads the plans catalog for price copy so the two surfaces cannot drift.
    features: ['Pick a movie or show by time and service', 'Unlimited and smart lists', 'Deeper viewing stats', 'Live calendar subscription'],
    cycle: 'Choose your billing cycle',
    monthly: 'Monthly',
    yearly: 'Yearly',
    checkout: 'Explore Premium',
    comingSoon: 'plot Premium',
    exploreHint: 'New subscribers get a 7-day free trial. You won’t be charged until 7 days after you start.',
    portalHint: 'Update payment details, view invoices or cancel your subscription.',
    supportTitle: 'A little support goes a long way.',
    supportHint: 'Don’t want to subscribe but like what Plot is doing? Feel free to support it on Ko-fi. Plot is built and run by a solo developer with no external funding or backing. Every contribution helps keep it running, growing and, most importantly, independent.',
    supportAction: 'Support on Ko-fi',
    supportNote: 'Optional support. A Ko-fi tip does not activate Premium.',
    viewPremium: 'Explore Premium',
    syncComingSoon: 'Connections are not available',
    syncComingSoonMessage: 'Manual imports stay free.',
    confirming: 'Confirming your subscription. This may take a moment.',
    // The membership card: what a Premium member sees here in place of the
    // sales pitch (core/membership.js decides which state applies).
    membership: {
      status: { active: 'Active', trial: 'Free trial', ending: 'Ending', attention: 'Payment needed', granted: 'Active' },
      renews: (date) => `Renews on ${date}.`,
      trialEnds: (date) => `Your free trial ends on ${date}. Your first payment is taken then.`,
      ends: (date) => `Your membership ends on ${date}. You keep Premium until then.`,
      includedTitle: 'In your membership',
      open: (label) => `Open ${label}`,
    },
  },
  region: {
    openRegionSettings: 'Open region settings',
    failedToSaveRegion: 'We couldn’t save your region. Try again in a moment.',
    intro: 'Used to show content and streaming services available in your region.',
  },
  timezone: {
    failedToSaveTimezone: 'Failed to save your timezone.',
    openTimezoneSettings: 'Open timezone settings',
    searchPlaceholder: 'Search timezones…',
    useDevice: (name) => `Use device timezone · ${name}`,
  },
  clearSelected: (count) => `Clear Selected (${count})`,
  selectListsToClear: 'Select lists to clear',

  avatar: {
    profilePhoto: 'Profile photo',
    chooseImageFile: 'Please choose an image file.',
    tooLarge: (maxMb) => `Profile photos must be under ${maxMb}MB.`,
    uploadFailed: 'We could not upload your photo. Please try again.',
    saveFailed: 'We could not save your photo. Please try again.',
    removeFailed: 'We could not remove your photo. Please try again.',
    savePhoto: 'Save photo',
    shownOnProfile: 'Shown on your public profile',
    sizeHint: (maxMb) => `JPG or PNG · up to ${maxMb}MB`,
    change: 'Change',
    addPhoto: 'Add photo',
  },

  feedback: {
    bugReportLabel: 'Bug report',
    bugReportDescription: 'Something broke, behaved oddly, or felt unreliable.',
    featureRequestLabel: 'Feature request',
    featureRequestDescription: 'An idea that would make Plot more useful or more delightful.',
    generalFeedbackLabel: 'General feedback',
    generalFeedbackDescription: 'Anything else about the experience, product, or taste of the app.',
    notSaved: 'Your feedback was not saved. Please try again.',
    reportABug: 'Report a bug',
    leaveFeedback: 'Leave feedback',
    panelTitle: 'Send feedback',
    imagesSkipped: 'Some files were skipped. Screenshots need to be JPEG, PNG, WebP or GIF, within the size limit.',
  },

  errors: {
    failedToSaveStreamingPlatforms: 'Failed to save your streaming platforms.',
    failedToSaveChannels: 'Failed to save your channels.',
    failedToSaveGenres: 'Failed to save your genres.',
    failedToUpdateMarketingEmails: 'Failed to update your email preference.',
    failedToClearWatchHistory: 'Failed to clear watch history.',
    failedToClearLists: 'Failed to clear your lists.',
    failedToDeleteCustomList: 'Failed to delete a custom list.',
    failedToExportData: 'Failed to export your data.',
    failedToRevokeCalendarLink: 'Failed to revoke your calendar link.',
    couldNotUpdateName: 'Could not update name. Try again.',
    enterAName: 'Enter a name.',
    enterAValidEmail: 'Enter a valid email address.',
    emailAlreadyInUse: 'That email is already in use.',
    couldNotUpdateEmail: 'Could not update email. Try again.',
  },

  confirm: {
    clearWatchHistoryTitle: 'Clear watch history?',
    clearWatchHistoryMessage: 'This will permanently delete all your watched entries. This cannot be undone.',
    clearHistory: 'Clear history',
    deleteAccountTitle: 'Delete account?',
    deleteAccountMessage: 'This will permanently delete your account and all your data. Any Plot subscription will be canceled immediately. This cannot be undone.',
    deleteAccount: 'Delete account',
    deleteAccountPhrase: 'delete account',
    revokeCalendarLinkTitle: 'Revoke calendar link?',
    revokeCalendarLinkMessage: 'Your calendar app will stop receiving updates. You can generate a new link at any time.',
    revoke: 'Revoke',
  },

  shareTaglines: [
    'This is where my evenings and weekends go.',
    'Everything I love to watch, in one place.',
    'A curated view of my screen time.',
    "Keep up with what I'm watching, on plot.",
  ],
  shareTitleWithUsername: (username) => `@${username} on Plot`,
  shareTitleDefault: 'My profile',
  shareJoinMe: 'Join me on Plot',
  inviteText: "Join me on plot. Here's what I'm watching.",

  addYourName: 'Add your name',
  signOut: 'Sign out',
  makePrivate: 'Make private',
  makePublic: 'Make public',

  username: {
    checkingAvailability: 'Checking availability…',
    available: 'Available',
    taken: 'That username is taken',
    formatHint: '3–30 chars · lowercase letters, numbers, hyphens',
    error: 'Something went wrong. Try again',
  },

  invite: 'Invite',

  integrations: {
    groupTitle: 'Integrations',
    openStreamingPlatforms: 'Open streaming platforms',
    streamingPlatformsLabel: 'Streaming platforms',
    openMyChannels: 'Open my channels',
    myChannelsLabel: 'Channels',
    openGenres: 'Open genres',
    genresLabel: 'Genres',
    selectedCount: (n) => `${n} selected`,
    plexName: 'Plex',
    plexBlurb: 'One-off history import stays free.',
    traktName: 'Trakt',
    traktBlurb: 'One-off history import stays free.',
    simklName: 'Simkl',
    simklBlurb: 'Manually exchange watch history with Simkl',
    pausedNeedsPremium: 'Paused',
    syncNeedsPremium: 'Manual imports stay free',
    syncNeedsPremiumMessage: 'Import watch history yourself. That stays on Free.',
    requestedAccessMessage: (name) => `Requested access: ${name}`,
    requested: 'Requested ✓',
    requestAccess: 'Request access',
    disconnect: 'Disconnect',
    // Plex and Trakt stay on import wording. Simkl is the manual exchange that
    // still uses connectedLastSynced and syncNow.
    connected: 'Connected',
    importing: IMPORT_VIEW.importing,
    connectedLastSynced: (date) => `Connected · Last synced ${date}`,
    never: 'never',
    notConnected: 'Not connected',
    connectPlex: 'Connect Plex',
    connectTraktToSync: 'Connect your Trakt account.',
    connectTrakt: 'Connect Trakt',
    connectSimkl: 'Connect Simkl',
    syncNow: 'Sync now',
    importWatchHistory: 'Import watch history',
    importWatchHistoryLabel: 'Import Watch History',
    importWatchHistoryHint: 'Import from Netflix, Prime, Disney+, Max or Apple TV+',
  },


  kidsContent: {
    label: 'Kids content',
    onHint: 'Show movies and shows made for kids in Discover and More like this.',
    offHint: 'Kids and family content is hidden from Discover and More like this.',
  },

  // Deliberately makes no promise about frequency — the digest is sent by hand,
  // so a stated cadence would be a promise nothing keeps.
  marketingEmails: {
    label: 'Email digest',
    onHint: "You'll get the Plot digest by email. Unsubscribe any time.",
    offHint: 'The chart, what to watch this weekend, and what just landed on streaming.',
  },

  // Theme picker. Palette values and the Premium rule live in
  // @plot/core/tokens.js + themes.js. Mobile and web both read them.
  // Sidebar order (web), profile.ui_prefs.sidebar. Free.
  sidebar: {
    rowLabel: 'Sidebar order',
    rowHint: 'Choose the order of the menu on the left',
    valueDefault: 'Default',
    valueCustom: 'Custom',
    title: 'Sidebar order',
    body: 'Use the arrows to put the menu in the order you like. Search stays at the top and Settings at the bottom.',
    moveUp: (name) => `Move ${name} up`,
    moveDown: (name) => `Move ${name} down`,
    drag: (name) => `Drag to reorder ${name}`,
    reset: 'Reset order',
    done: 'Done',
    saveError: 'That change didn’t save. Try again.',
  },

  appearance: {
    label: 'Appearance',
    optionsLabel: 'Appearance options',
    modes: { light: 'Light', dark: 'Dark', system: 'System' },
    themesLabel: 'Themes',
    themesOptionsLabel: 'Themes',
    // `colour` is regionalWords('color', region).nounLower from @plot/core/spelling.js.
    themesHint: (colour) => `Each theme comes in light and dark, with its own accent ${colour}.`,
    themesLockedHint: 'Premium themes. The default look stays free in light, dark and system.',
    // Keyed by family id (the default, then themeFamilies in
    // @plot/core/tokens.js).
    families: {
      default: 'Default',
      sage: 'Sage',
      mist: 'Mist',
      blush: 'Blush',
      plum: 'Plum',
      ink: 'Ink',
    },
    lockedTheme: (name) => `${name} (Premium)`,
    // Opens the Themes gallery (/settings/themes) from the Settings row, for everyone.
    preview: 'Preview',
    previewLabel: 'Preview every theme',
    // The Themes gallery page.
    gallery: {
      title: 'Themes',
      back: 'Settings',
      intro: 'How Plot looks on this browser. Every theme comes in light and dark and follows the Light, Dark and System setting. The default is free; Premium themes change the paper, the ink and the accent, never what anything means.',
      free: 'Free',
      inUse: 'In use',
      applyLabel: (name) => `Use ${name}`,
      lockedNote: 'Premium themes are part of Premium. You can look here, and the default stays free in light, dark and system.',
    },
    // The quick switcher inside the desktop sidebar's account menu.
    switcher: {
      thisBrowser: 'This browser',
      mode: 'Mode',
      current: (name, premium) => (premium ? `${name} · Premium` : name),
    },
    // The upgrade sheet when a Free viewer picks a Premium theme.
    previewing: (name) => `That’s ${name}, in light and dark.`,
  },

  premium: {
    groupTitle: 'plot Premium',
    youHavePremium: 'You have Plot Premium',
    thankYou: 'Thank you for keeping Plot running',
    opening: 'Opening…',
    manageSubscription: 'Manage subscription',
    accessProvidedByPlot: 'Your Premium access is provided by Plot. There is no Stripe subscription to manage.',
    paymentNeedsAttention: 'Your payment needs attention. Manage your subscription to update your payment method.',
    subscriptionEnded: 'Your subscription is not active. Your lists and watch history are still available.',
    cancellationScheduled: 'Your subscription is set to end after the current paid period.',
    thanksForTip: 'Thanks for supporting Plot ♥',
    activationPending: 'Your checkout is complete. We are waiting for payment confirmation. If Premium does not appear, refresh this page or contact support.',
    activeThankYou: 'Plot Premium is active. Thank you ♥',
    upsellLabel: 'Go Premium',
    upsellBlurb: 'Find tonight’s movie, keep up with releases and choose together.',
    upgradeButton: 'Explore Premium',
  },

  // Settings › Connections › Your sources (Oct 2026): accounts you connected
  // and files you uploaded, one row each, with their own history.
  sources: {
    groupTitle: 'Your sources',
    intro: 'Bring your watch history in from the apps you’ve used. Imports never change what’s already in Plot.',
    addSource: 'Add a source',
    addSourceTitle: 'Add a source',
    addSourceSub: 'Your ratings, watch dates and lists come with it.',
    emptyTitle: 'Bring your history over',
    emptyBody: 'Connect Trakt, Plex or Simkl, or upload an export from Letterboxd, Netflix, Prime Video, Disney+, Max, Apple TV+ or IMDb.',
    foot: 'Imports never change what’s already in Plot. Titles stay if you remove a source.',
    // Status chips.
    chipConnected: 'Connected',
    chipImporting: 'Importing',
    chipQueued: 'Queued',
    chipNeedsServer: 'Needs a server',
    chipToMatch: (n) => `${n} to match`,
    chipStopped: 'Stopped',
    chipDone: 'Done',
    chipCancelled: 'Cancelled',
    // Status line parts.
    connectedAs: (name) => `as ${name}`,
    checksDaily: 'Checks daily',
    lastImport: (date, count) => `Last import ${date}, ${count}`,
    imported: (date, count) => `Imported ${date} · ${count}`,
    previousImport: (date, count) => `Previous import ${date}, ${count}`,
    pickServer: 'Pick a server and profile to import',
    startsAfter: (name) => `Starts after ${name}`,
    titles: (n) => `${Number(n).toLocaleString()} ${n === 1 ? 'title' : 'titles'}`,
    // Row actions.
    chooseServer: 'Choose server',
    finishMatching: 'Finish matching',
    tryAgain: 'Try again',
    importAgain: 'Import again',
    cancel: 'Cancel',
    review: 'Review',
    open: (name) => `Open ${name}`,
    // Detail sheet.
    automaticLabel: 'Keep importing new watches',
    automaticHint: (name) => `Checks ${name} every day. Included with Premium.`,
    automaticNeedsPremium: 'Automatic imports are Premium',
    automaticNeedsPremiumMessage: 'Plot checks your account every day and brings new watches in by itself. One-off imports stay free.',
    importHistory: 'Import history and watchlist',
    importFromProfile: 'Import from this profile',
    importNewerExport: 'Import a newer export',
    // TMDB keeps no connection (packages/core/tmdbAccount.js): each import signs in again.
    importTmdbAgain: 'Import from TMDB again',
    importNewerHint: 'Only new entries are added.',
    history: 'History',
    noHistory: 'No imports yet.',
    running: 'running',
    duplicateWatch: 'Possible duplicate watch',
    keepWatch: 'Keep as a separate watch',
    skipWatch: 'Skip this watch',
    remove: (name) => `Remove ${name}`,
    removeTitle: (name) => `Remove ${name}?`,
    removeMessage: (name, count) => `This disconnects ${name}. ${count ? `The ${count} already imported stay in your history.` : 'Everything already imported stays in your history.'}`,
    removeConfirm: 'Remove',
    stays: 'Everything already imported stays in Plot.',
    done: 'Done',
  },

  calendarFeed: {
    groupTitle: 'Calendar',
    subscribeLabel: 'Subscribe to Calendar',
    needsPremium: 'A live calendar feed needs Plot Premium',
    needsPremiumMessage: 'Live calendar subscription is included with Plot Premium. The one-time snapshot on this page stays free.',
    liveFeedPrivate: 'Live feed of your watchlist',
    getUrlHint: 'Get a URL for Google or Apple Calendar',
    requestedCalendarSubscribeMessage: 'Requested access: Calendar subscribe',
    copyLink: 'Copy link',
    generating: 'Generating…',
    generateLink: 'Generate link',
    exportLabel: 'Export to Calendar',
    loadingEvents: 'Loading events…',
    eventCount: (n) => `${n} event${n !== 1 ? 's' : ''} · one-time snapshot`,
    downloadIcs: 'Download .ics',
    shareIcs: 'Share .ics',
    snapshotHint: 'One-time file of upcoming releases. It does not stay updated.',
    emptySnapshot: 'Nothing upcoming to export yet.',
    shareFailed: 'Could not share your calendar file. Please try again.',
  },

  export: {
    label: 'Export Your Data',
    hint: 'Watchlist, history, lists and more as JSON or CSV',
    preparing: 'Preparing…',
    downloadJson: 'Download .json',
    downloadCsv: 'Download .csv',
  },

  support: {
    groupTitle: 'Support',
    supportPlot: 'Support Plot',
    kofiHint: 'Help keep Plot ',
    kofiHintContinued: 'subscription-free',
    reportABugAria: 'Report a bug',
    reportABugLabel: 'Report a Bug',
    leaveFeedbackAria: 'Leave feedback',
    leaveFeedbackLabel: 'Leave Feedback',
  },

  // Data-source attribution. TMDB's API terms require the notice below verbatim
  // and ask for it on an About or Credits style surface rather than buried in
  // legal pages, which is why this is its own settings group and not a line in
  // the Terms page. TVMaze and OMDb ask for credit too, so they sit here with it.
  credits: {
    groupTitle: 'Credits',
    intro: 'Plot is built on data from these sources.',
    tmdbName: 'TMDB',
    tmdbNotice: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
    tvmazeName: 'TVmaze',
    // Names the TV guide only while it is shown (GUIDE_ENABLED in features.js).
    tvmazeNotice: GUIDE_ENABLED ? 'Episode air dates and the TV guide use the TVmaze API.' : 'Episode air dates use the TVmaze API.',
    omdbName: 'OMDb',
    omdbNotice: 'Critic scores are retrieved through the OMDb API.',
    igdbName: 'IGDB',
    // Shown only while games are (MEDIA_CATALOG_ENABLED in features.js): null
    // hides the row, so Plot never credits a source it is not calling.
    igdbNotice: MEDIA_CATALOG_ENABLED ? 'Game details and cover art come from IGDB.' : null,
    anilistName: 'AniList',
    // Same rule as the IGDB row: hidden while anime and manga are off.
    anilistNotice: MEDIA_CATALOG_ENABLED ? 'Anime and manga data from AniList.' : null,
  },

  dangerZone: {
    groupTitle: 'Danger Zone',
    clearListsAria: 'Clear lists',
    clearListsLabel: 'Clear Lists',
    clearWatchHistoryAria: 'Clear watch history',
    clearWatchHistoryLabel: 'Clear Watch History',
    deleteAccountAria: 'Delete account',
    // Same string as deleteAccountAria above; kept as separate keys because the
    // visible label and the aria label are free to diverge.
    deleteAccountLabel: 'Delete account',
  },

  myPlatforms: 'Streaming platforms',
  clearing: 'Clearing…',
  verifyEmail: {
    sent: 'Sent',
    tryAgain: 'Try again',
    verifyNow: 'Verify now',
  },
  genres: {
    loadError: "We couldn't load the genre list.",
    tryAgain: 'Try again',
  },
};
