// Settings, the Premium paywall, Imports and Delete account (Stage B; Figma
// "Web / Settings", "Web / Premium / Paywall", "Web / Imports" and
// "Web / Settings / Delete account", with their "Mobile /" frames). Shared by
// web and iPhone. A string another catalog module already owns is read from
// there.

import { APP_SHELL } from './appShell.js';
import { AUTH_PAGE } from './authPage.js';
import { COMMON } from './common.js';
import { CONFIRM_MODAL } from './confirmModal.js';
import { IMPORT_JOBS } from './importJobs.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PLANS_PAGE } from './plansPage.js';
import { RATE_PROMPT } from './ratePrompt.js';
import { SETTINGS_VIEW } from './settingsView.js';

const count = (n) => Number(n).toLocaleString('en-US');

export const SETTINGS_STAGE_B = {
  title: SETTINGS_VIEW.page.title,
  navigation: SETTINGS_VIEW.page.navigation,
  back: COMMON.back,

  // The heading over each section's screen. Keys are the live Settings section
  // ids, so an old link (/settings?section=billing) opens the same place.
  // Viewing is named as the row that opens it (moreSections.viewing), not
  // "Preferences", which is the card on the first screen.
  sections: {
    account: APP_SHELL.accountMenu,
    viewing: SETTINGS_VIEW.page.sections.viewing.title,
    connections: 'Your data',
    billing: PLANS_PAGE.eyebrow,
    privacy: PLANS_PAGE.privacy,
    help: 'Help',
  },

  // The headings over each card.
  groups: {
    account: APP_SHELL.accountMenu,
    preferences: 'Preferences',
    data: 'Your data',
    premium: PLANS_PAGE.eyebrow,
    export: 'Export',
    more: APP_SHELL.more,
    danger: 'Danger zone',
    // One heading over the watchlist and episode alert switches, both apps
    // (Savannah, 29 Dec 2026). Push notifications keeps its own group.
    alerts: 'Alerts',
    // iPhone's single-list Settings (28 Dec 2026): Appearance with Customize
    // Home, and the one row that holds the legal pages and credits.
    look: 'Look and layout',
    legal: 'Terms, privacy and credits',
  },

  rows: {
    email: AUTH_PAGE.emailLabel,
    region: SETTINGS_VIEW.page.regionLabel,
    appearance: SETTINGS_VIEW.appearance.label,
    track: 'What you track',
    importFrom: 'Import from another app',
    exportData: 'Export my data',
    seePremium: 'See what you get',
    manage: SETTINGS_VIEW.premium.manageSubscription,
    deleteAccount: SETTINGS_VIEW.dangerZone.deleteAccountLabel,
  },
  opening: SETTINGS_VIEW.premium.opening,
  // What a chevron row says to a screen reader: where it leads.
  open: (label) => `Open ${label}`,
  // The summary card at the top on phones: "you@example.com · Premium".
  summary: (email, plan) => [email, plan].filter(Boolean).join(' · '),
  planPremium: SETTINGS_VIEW.page.planPremium,
  noName: SETTINGS_VIEW.page.noName,
  openAccount: 'Open your profile and account',
  // The rest of a section: everything Settings does that the new cards do not
  // show yet. Rows are named by the page they open.
  moreSections: {
    account: SETTINGS_VIEW.page.sections.account.title,
    viewing: SETTINGS_VIEW.page.sections.viewing.title,
    connections: SETTINGS_VIEW.page.sections.connections.title,
    billing: SETTINGS_VIEW.page.sections.billing.title,
    privacy: SETTINGS_VIEW.page.sections.privacy.title,
    help: SETTINGS_VIEW.page.sections.help.title,
  },

  // ── Paywall ──
  paywall: {
    title: PLANS_PAGE.eyebrow,
    subtitle: 'More room for everything you track.',
    planLabel: PLANS_PAGE.upgradeSheet.planLabel,
    yearly: SETTINGS_VIEW.billing.yearly,
    monthly: SETTINGS_VIEW.billing.monthly,
    yearlyPrice: PLANS_PAGE.upgradeSheet.yearlyPrice,
    monthlyPrice: PLANS_PAGE.upgradeSheet.monthlyPrice,
    notNow: RATE_PROMPT.dismiss,
    // Read each time it is drawn: the list follows the app (copy/plansPage.js).
    get features() { return PLANS_PAGE.planSummary; },
    // iPhone: also names custom artwork, which only the iPhone title page offers so far.
    get featuresIphone() { return PLANS_PAGE.planSummaryIphone; },
    featuresLabel: 'What Premium adds',
  },

  // ── Imports ──
  imports: {
    title: 'Import your history',
    // Trakt and Simkl stay connected for Sync now (and Simkl's Premium
    // automatic sync), so the page no longer says every import is one-time.
    intro: 'Bring in what you logged somewhere else. Most imports copy your history into Plot once. Trakt and Simkl can stay connected and sync again. Plot never writes back to the other app.',
    sourcesLabel: 'Apps you can import from',
    idle: { connect: ONBOARDING_FLOW.pick5.express.connect, upload: ONBOARDING_FLOW.pick5.express.upload, sync: 'Copy your history, then sync anytime' },
    importAction: COMMON.import,
    importFrom: (name) => `Import from ${name}`,
    // An import runs on Plot's side, so the page can be closed.
    keepsGoing: 'You can leave, it keeps going.',
    waiting: (name) => `Starts after ${name}.`,
    added: (n) => `${count(n)} ${n === 1 ? 'title' : 'titles'} added to your library`,
    imported: 'Imported',
    toMatch: IMPORT_JOBS.card.review,
    finishMatching: IMPORT_JOBS.card.reviewCta,
    finishMatchingFor: (name) => `Finish matching your ${name} import`,
    tryAgain: IMPORT_JOBS.card.retryCta,
    tryAgainFor: (name) => `Try the ${name} import again`,
    importing: (name) => `Importing from ${name}`,
    finished: (n) => `Import finished. ${count(n)} ${n === 1 ? 'title' : 'titles'} added`,
  },

  // ── Delete account ──
  deleteAccount: {
    title: SETTINGS_VIEW.confirm.deleteAccountTitle,
    message: SETTINGS_VIEW.confirm.deleteAccountMessage,
    exportFirst: 'You can export your data first from Settings.',
    phrase: SETTINGS_VIEW.confirm.deleteAccountPhrase,
    typeToConfirm: CONFIRM_MODAL.typeToConfirm,
    cancel: COMMON.cancel,
    confirm: SETTINGS_VIEW.confirm.deleteAccount,
    working: CONFIRM_MODAL.working,
    failed: CONFIRM_MODAL.failed,
  },
};
