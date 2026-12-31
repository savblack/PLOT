import assert from 'node:assert/strict';
import test from 'node:test';

import { PLANS_PAGE, ASSURANCES_WITHOUT_CARD_TRIAL, ASSURANCES_FREE_DAYS, ASSURANCES_CHARGED_NOW } from '../../copy/plansPage.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';
import { TRACKING } from '../../copy/tracking.js';

const TRIAL = '7-day free trial for new subscribers. You won’t be charged until 7 days after you start. Cancel during the trial and you pay $0.';

test('premium price copy is US$3/month or US$24/year, taxes included', () => {
  assert.equal(PLANS_PAGE.premium.priceSummary, '$3/month or $24/year');
  assert.equal(PLANS_PAGE.premium.priceTerms, '$24 a year or $3 a month, taxes included');
  assert.equal(PLANS_PAGE.premium.monthlyBilled, 'US$3 billed monthly · taxes included');
  assert.equal(PLANS_PAGE.premium.annualBilled, 'US$24 billed yearly · taxes included');
  assert.equal(PLANS_PAGE.premium.price, '$3');
});

test('the trial note says the charge is 7 days later', () => {
  assert.equal(PLANS_PAGE.premium.trialNote, TRIAL);
  assert.match(PLANS_PAGE.fineprint, /14 days of everything/);
  assert.match(PLANS_PAGE.fineprint, /local currency/);
  for (const line of [
    '7-day free trial for new subscribers',
    'You won’t be charged until 7 days after you start',
    'Cancel during the trial and you pay $0',
    'Nothing you save is ever removed',
  ]) {
    assert.ok(PLANS_PAGE.assurances.includes(line), line);
  }
  assert.equal(PLANS_PAGE.assurances.includes('Nothing to pay today'), false);
});

test('closed checkout is a waitlist, not the generic retry line', () => {
  assert.match(PLANS_PAGE.checkoutClosed, /isn’t open yet/);
  assert.match(PLANS_PAGE.checkoutClosedDetail, /US\$3\/month or US\$24\/year/);
  assert.match(PLANS_PAGE.checkoutClosedAnswer, /Not yet/);
  assert.match(PLANS_PAGE.waitlistAction, /Join the waitlist/);
  assert.match(PLANS_PAGE.waitlistHint, /when checkout opens/);
  assert.match(PLANS_PAGE.checkoutUnavailable, /isn’t available right now/);
  assert.doesNotMatch(PLANS_PAGE.checkoutMessage, /not open yet|coming soon/i);
  assert.doesNotMatch(PLANS_PAGE.checkoutClosedDetail, /—/);
});

test('a failed web checkout says so plainly, and mobile keeps the closed-checkout wording with the trial', () => {
  assert.match(PLANS_PAGE.checkoutMessage, /couldn’t start checkout/);
  assert.doesNotMatch(PLANS_PAGE.checkoutMessage, /not open yet|coming soon/i);
  // Mobile's closed state is the waitlist, so there is no closed-checkout message.
  assert.equal(PLANS_PAGE.mobileCheckoutMessage, undefined);
  assert.equal(SETTINGS_VIEW.billing.comingSoonMessage, undefined);
  assert.match(SETTINGS_VIEW.billing.exploreHint, /7-day free trial/);
  assert.doesNotMatch(SETTINGS_VIEW.billing.exploreHint, /not open yet|needs a card/);
  assert.doesNotMatch(SETTINGS_VIEW.billing.exploreHint, /nothing to pay today/i);

  const upgrade = PLANS_PAGE.faqs.find(item => item.q === 'Can I upgrade now?');
  assert.equal(upgrade.closed, true);
  assert.doesNotMatch(upgrade.a, /not open|Not yet/);
  assert.match(upgrade.a, /US\$3\/month or US\$24\/year, taxes included\. Cancel anytime/);
  assert.doesNotMatch(upgrade.a, /does not start a payment or a trial/);
});

test('public copy does not sell automatic Plex or Trakt sync as Premium', () => {
  const blob = JSON.stringify({ PLANS_PAGE, SETTINGS_VIEW, TRACKING });
  assert.equal(PLANS_PAGE.premiumCard.some(row => row.icon === 'sync'), false);
  assert.equal(PLANS_PAGE.premiumFeatures.some(row => row.id === 'autoSync'), false);
  assert.equal(PLANS_PAGE.planSummary.some(line => /plex|trakt|sync/i.test(line)), false);
  assert.deepEqual(SETTINGS_VIEW.billing.features, PLANS_PAGE.planSummary);
  assert.equal(PLANS_PAGE.faqs.some(item => /sync/i.test(item.q) || /plex|trakt/i.test(item.a)), false);
  assert.match(PLANS_PAGE.freeFeatures.find(item => item.id === 'imports').description, /Import watch history yourself/);
  assert.doesNotMatch(PLANS_PAGE.freeFeatures.find(item => item.id === 'imports').description, /automatic|premium/i);
  assert.equal(TRACKING.connectPlex, SETTINGS_VIEW.integrations.connectPlex);
  assert.equal(SETTINGS_VIEW.integrations.requestedAccessMessage('Plex'), 'Requested access: Plex');
  assert.equal(SETTINGS_VIEW.integrations.connected, 'Connected');
  assert.equal(SETTINGS_VIEW.integrations.importing, 'Importing…');
  for (const line of [
    TRACKING.sync,
    TRACKING.enableAutomatic,
    TRACKING.disableAutomatic,
    TRACKING.enableOutgoing,
    TRACKING.disableOutgoing,
    TRACKING.outgoingDescription,
    TRACKING.never,
    TRACKING.success('1 Jan'),
    TRACKING.statuses.running,
    SETTINGS_VIEW.integrations.plexBlurb,
    SETTINGS_VIEW.integrations.traktBlurb,
    SETTINGS_VIEW.integrations.connectTraktToSync,
    SETTINGS_VIEW.sources.removeMessage('Trakt', '12 titles'),
    SETTINGS_VIEW.sources.removeMessage('Plex', ''),
  ]) {
    assert.doesNotMatch(line, /automatic|two-way|outgoing|sync/i, line);
  }
  assert.equal(SETTINGS_VIEW.sources.removeMessage('Trakt', '12 titles'), 'This disconnects Trakt. The 12 titles already imported stay in your history.');
  assert.equal(SETTINGS_VIEW.sources.removeMessage('Plex', ''), 'This disconnects Plex. Everything already imported stays in your history.');
  assert.doesNotMatch(SETTINGS_VIEW.sources.removeMessage('Trakt', '12 titles'), /check|poll|automatic|sync/i);
  for (const pattern of [
    /automatic plex/i,
    /plex and trakt sync/i,
    /automatic plex\/trakt/i,
    /syncing is planned/i,
    /automatic syncing/i,
    /needs plot premium to sync/i,
    /automatic updates require premium/i,
    /premium is required for automatic/i,
    /part of plot premium/i,
    /connect plex \(premium\)/i,
  ]) {
    assert.doesNotMatch(blob, pattern);
  }
});

test('live calendar subscription is a Premium benefit that exists', () => {
  const alerts = PLANS_PAGE.faqs.find(item => item.q === 'Are these alerts available now?');
  assert.match(alerts.a, /Live calendar subscription is available with Plot Premium/);
  assert.doesNotMatch(alerts.a, /planned Premium features/);
  assert.equal(SETTINGS_VIEW.billing.calendarComingSoon, undefined);
  assert.match(SETTINGS_VIEW.calendarFeed.needsPremiumMessage, /one-time snapshot/);
  assert.doesNotMatch(SETTINGS_VIEW.calendarFeed.needsPremiumMessage, /coming soon|planned/i);
  const calendar = PLANS_PAGE.premiumFeatures.find(item => item.id === 'calendarSubscription');
  assert.equal(calendar.live, true);
});

test('free stays free and does not inherit the premium trial', () => {
  assert.equal(PLANS_PAGE.free.price, '$0');
  assert.equal(PLANS_PAGE.free.planNote, 'Free plan, always');
  const free = PLANS_PAGE.faqs.find(item => item.q === 'What happens to Free?');
  assert.match(free.a, /Free stays free/);
  assert.doesNotMatch(free.a, /follow|profile/i);
});

test('smart lists are available on both plans', () => {
  const smart = PLANS_PAGE.premiumFeatures.find(item => item.id === 'smartLists');
  assert.equal(smart, undefined);
  assert.equal(PLANS_PAGE.comparison.groups.flatMap(group => group.rows).find(row => row.label === 'Smart lists').free, true);
  assert.ok(PLANS_PAGE.upgradeSheet.reasons.smartLists);
});

test('the plans FAQ states the refund policy and keeps consumer-law rights', () => {
  const refund = PLANS_PAGE.faqs.find(f => f.q === 'Can I get a refund?');
  assert.ok(refund);
  assert.match(refund.a, /Ask within 30 days of a payment for a full refund/);
  assert.match(refund.a, /iPhone purchases follow Apple’s refund rules/);
  assert.match(refund.a, /rights under consumer law are not affected/);
});

test('the upgrade sheet states the same prices and trial as the plans page', () => {
  const S = PLANS_PAGE.upgradeSheet;
  // $3 a month and $24 a year, as premium.priceTerms says. If the price
  // moves, every one of these has to move with it. Inside the sheet the price
  // is written one way, "$24", on the plan row and in the line under the button.
  assert.match(PLANS_PAGE.premium.priceTerms, /\$24 a year or \$3 a month, taxes included/);
  assert.equal(S.yearlyPrice, '$24 a year');
  assert.equal(S.monthlyPrice, '$3 a month');
  assert.equal(S.price.yearly, `${S.yearlyPrice}, taxes included. Cancel anytime.`);
  assert.equal(S.price.monthly, `${S.monthlyPrice}, taxes included. Cancel anytime.`);
  // The trial version is the same sentence with "Then" in front, never a different price.
  assert.equal(S.afterTrial.yearly, `Then ${S.price.yearly}`);
  assert.equal(S.afterTrial.monthly, `Then ${S.price.monthly}`);
  // Seven days, as the plans page and the server's PREMIUM_TRIAL_DAYS say.
  assert.match(PLANS_PAGE.premium.trialNote, /^7-day free trial/);
  assert.equal(S.trialTitle, 'Try Premium free for 7 days.');
  // "4 months free": a year at the monthly price is US$36, the yearly plan is US$24.
  assert.equal(PLANS_PAGE.billing.annualBadge, '4 months free');
  assert.equal((36 - 24) / 3, 4);
  for (const line of [S.trialTitle, S.seeAll, S.yearlyPrice, S.monthlyPrice, ...Object.values(S.price), ...Object.values(S.afterTrial)]) assert.doesNotMatch(line, /—/);
});

test('the assurance lines without a card trial promise no trial', () => {
  assert.deepEqual(ASSURANCES_WITHOUT_CARD_TRIAL, [
    '14 days of everything for every new account',
    'Go Premium during them and pay nothing until they end',
    'Cancel Premium anytime',
    'Nothing you save is ever removed',
  ]);
});

// A first subscription started inside the 14 days is charged when they end
// (Savannah, 31 Dec 2026; premiumTrialDays in supabase/functions/_shared/billingPolicy.ts).
test('the wording follows when the first charge lands', () => {
  const P = PLANS_PAGE;
  // Signed out: the 14 days, and that going Premium inside them costs nothing until they end.
  assert.match(P.premium.startNote, /new account starts with 14 days of everything/);
  assert.match(P.premium.startNote, /won’t be charged until they end/);
  // Inside the 14 days, never subscribed: the date, when it is known.
  assert.equal(P.premium.freeDaysNote('January 15'), 'Go Premium now and you won’t be charged until your 14 days end on January 15. Cancel before then and you pay $0.');
  assert.equal(P.premium.freeDaysNote(''), 'Go Premium now and you won’t be charged until your 14 days end. Cancel before then and you pay $0.');
  assert.deepEqual(ASSURANCES_FREE_DAYS, ['You won’t be charged until your 14 days end', 'Cancel before then and you pay $0', 'Nothing you save is ever removed']);
  // No days to wait out (they are over, or a returning subscriber): no promise of free days at all.
  for (const line of [P.premium.chargedNowNote, ...ASSURANCES_CHARGED_NOW]) assert.doesNotMatch(line, /14 days|free|won’t be charged|\$0/i, line);
  assert.deepEqual(ASSURANCES_CHARGED_NOW, ['Cancel Premium anytime', 'Nothing you save is ever removed']);
  // The sheet's line is the plain price line with the wait in front, never another price.
  const S = P.upgradeSheet;
  assert.equal(S.afterFreeDays('January 15').yearly, `No charge until your 14 days end on January 15. Then ${S.price.yearly}`);
  assert.equal(S.afterFreeDays('').monthly, `No charge until your 14 days end. Then ${S.price.monthly}`);
});

// The 14 days of everything replace the 7-day card trial at checkout
// (docs/ops/free-plan-switch-on.md). A signed-out visitor has no billing read
// to hide a trial sentence behind, so nothing everyone is shown may name it.
test('what everyone is shown promises the 14 days, never the 7-day card trial', () => {
  const P = PLANS_PAGE;
  const shown = [
    P.premium.startNote, P.premium.freeDaysNote('January 15'), P.premium.chargedNowNote, P.fineprint, P.checkoutClosedDetail, P.checkoutClosedAnswer, P.freeIntro, P.free.tagline,
    ...ASSURANCES_WITHOUT_CARD_TRIAL, ...ASSURANCES_FREE_DAYS, ...ASSURANCES_CHARGED_NOW, ...Object.values(P.upgradeSheet.afterFreeDays('January 15')), ...P.faqs.map(item => item.a),
    ...P.freeCard.map(row => `${row.label} ${row.note ?? ''}`), ...P.premiumCard.map(row => `${row.label} ${row.note ?? ''}`),
  ];
  for (const line of shown) assert.doesNotMatch(line, /7[- ]day|7 days|free trial|first week|—/i, line);
  // Movies and TV can become read-only now, so this is no longer promised.
  assert.equal(JSON.stringify(P).includes('Everything free today stays free'), false);
});

test('the Free plan says what is kept after the 14 days', () => {
  const free = PLANS_PAGE.faqs.find(item => item.q === 'What happens to Free?');
  assert.match(free.a, /14 days of everything/);
  assert.match(free.a, /movies and TV, books and audiobooks, games, or anime and manga/);
  assert.match(free.a, /read-only, nothing you saved is removed/);
  assert.match(free.a, /once every 30 days/);
  assert.equal(PLANS_PAGE.freeIntro, '14 days of everything');
});

test('Settings credits name IGDB while games are switched on', async () => {
  const { MEDIA_CATALOG_ENABLED } = await import('../../features.js');
  assert.equal(SETTINGS_VIEW.credits.igdbName, 'IGDB');
  if (MEDIA_CATALOG_ENABLED) assert.match(SETTINGS_VIEW.credits.igdbNotice, /IGDB/);
  else assert.equal(SETTINGS_VIEW.credits.igdbNotice, null);
});

test('Settings credits name Hardcover while audiobooks are switched on', async () => {
  const { MEDIA_CATALOG_ENABLED } = await import('../../features.js');
  assert.equal(SETTINGS_VIEW.credits.hardcoverName, 'Hardcover');
  if (MEDIA_CATALOG_ENABLED) assert.match(SETTINGS_VIEW.credits.hardcoverNotice, /Hardcover/);
  else assert.equal(SETTINGS_VIEW.credits.hardcoverNotice, null);
});

test('Settings credits name AniList while anime and manga are switched on', async () => {
  const { MEDIA_CATALOG_ENABLED } = await import('../../features.js');
  assert.equal(SETTINGS_VIEW.credits.anilistName, 'AniList');
  if (MEDIA_CATALOG_ENABLED) assert.equal(SETTINGS_VIEW.credits.anilistNotice, 'Anime and manga data from AniList.');
  else assert.equal(SETTINGS_VIEW.credits.anilistNotice, null);
});
