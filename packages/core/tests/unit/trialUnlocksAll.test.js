// Every Premium feature is on during an account's 14 days, through one rule
// (freeType.js premiumExtrasOn), and off again after them with nothing
// removed (Savannah, 25 Dec 2026: "yes, everything should unlock").
//
// The pure gates are checked with the rule's own answers. The app surfaces
// are React and cannot run here, so the last test reads their source: each
// Premium gate must ask premiumExtras, not the membership (is_premium), or a
// trial account would see the feature locked while the database allows it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { freePlanAccess, inPremiumTrial, premiumExtrasOn, premiumExtrasStatus, premiumLooksOn } from '../../freeType.js';
import { PREMIUM_FAMILIES, canUseFamily, effectiveFamily, themeAfterPlanChange, appIconAfterPlanChange } from '../../themes.js';

const PREMIUM_THEME = PREMIUM_FAMILIES[0];
import { trialNoticeStage } from '../../trialStageB.js';
import { inThemeTrial } from '../../appHints.js';
import { canCreateCustomList, FREE_CUSTOM_LIST_CAP } from '../../premium.js';
import { normalizeHomeLayout, visibleHomePins } from '../../homeLayout.js';

const trial = { freeType: null, trialStarted: true, trialEndsAt: '2027-01-01T00:00:00Z', trialEnded: false, premium: false, picked: false, canChange: false, canChangeAt: null };
const over = { ...trial, trialEnded: true, freeType: 'screen' };
const overPicked = { ...trial, trialEnded: true, freeType: 'books', picked: true };
const ruleOff = { ...trial, trialEndsAt: null };
const member = { ...over, premium: true };

const inTrial = premiumExtrasOn(false, trial);
const afterTrial = premiumExtrasOn(false, over);

test('the rule: on in the 14 days and for members, off after them, unknown while loading', () => {
  assert.equal(inTrial, true);
  assert.equal(premiumExtrasOn(false, member), true);
  assert.equal(premiumExtrasOn(true, over), true);
  assert.equal(afterTrial, false);
  assert.equal(premiumExtrasOn(false, overPicked), false);
  assert.equal(premiumExtrasOn(false, ruleOff), false);
  assert.equal(premiumExtrasOn(false, null, { planPending: true }), null);
});

// The window (Savannah, 26 Dec 2026): greatest(signup, 1 Jan 2027) for 14
// days. The database answers trialStarted / trialEnded; these are its answers
// for an account made before 1 Jan, on each day that matters.
const JAN1 = Date.parse('2027-01-01T00:00:00Z');
const HOUR = 3_600_000;
const windowPlan = { freeType: null, trialStartsAt: '2027-01-01T00:00:00Z', trialEndsAt: '2027-01-15T00:00:00Z', premium: false, picked: false, canChange: false, canChangeAt: null };
const beforeJan1 = { ...windowPlan, trialStarted: false, trialEnded: false };
const duringWindow = { ...windowPlan, trialStarted: true, trialEnded: false };
const jan15NoPick = { ...windowPlan, trialStarted: true, trialEnded: true, freeType: 'screen' };

test('before 1 Jan: every media as now, Premium extras locked, no trial card, nothing cleared', () => {
  assert.equal(premiumExtrasOn(false, beforeJan1), false);
  assert.equal(premiumExtrasStatus(false, beforeJan1), 'off');
  assert.equal(freePlanAccess(beforeJan1).books, 'full');
  assert.equal(freePlanAccess(beforeJan1).screen, 'full');
  assert.equal(trialNoticeStage(beforeJan1, { now: JAN1 - 6 * 24 * HOUR }), null);
});

// Savannah, 26 Dec 2026: themes and the app icon "stay as they are now" until
// 1 Jan. A free account that picked a Premium theme since 18 Dec keeps it.
test('before 1 Jan: a Premium theme and app icon picked since 18 Dec stay, as they do today', () => {
  assert.equal(premiumLooksOn(false, beforeJan1), true);
  assert.equal(inThemeTrial(false, beforeJan1, true), true);
  assert.equal(canUseFamily(PREMIUM_THEME, premiumLooksOn(false, beforeJan1), true), true);
  assert.equal(effectiveFamily(PREMIUM_THEME, premiumLooksOn(false, beforeJan1), true), PREMIUM_THEME);
  // Nothing clears it: the status is not 'ended'.
  const status = premiumExtrasStatus(false, beforeJan1);
  assert.notEqual(status, 'ended');
  assert.equal(themeAfterPlanChange({ family: PREMIUM_THEME, mode: 'dark' }, status).changed, false);
  assert.equal(appIconAfterPlanChange('alternate', status), undefined);
  // Someone who already picked a free thing, or a signed-out read, gets no themes.
  assert.equal(premiumLooksOn(false, { ...beforeJan1, freeType: 'books' }), false);
  assert.equal(premiumLooksOn(null, null, { planPending: true }), null);
});

test('15 Jan: the theme and app icon go back to the default, like every other extra', () => {
  assert.equal(premiumLooksOn(false, jan15NoPick), false);
  assert.equal(inThemeTrial(false, jan15NoPick, true), false);
  const status = premiumExtrasStatus(false, jan15NoPick);
  assert.equal(status, 'ended');
  assert.equal(effectiveFamily(PREMIUM_THEME, premiumLooksOn(false, jan15NoPick), true), 'default');
  assert.deepEqual(themeAfterPlanChange({ family: PREMIUM_THEME, mode: 'dark' }, status), { preference: { family: 'default', mode: 'dark' }, changed: true });
  assert.equal(appIconAfterPlanChange('alternate', status), null);
  // A member keeps them.
  assert.equal(premiumLooksOn(true, jan15NoPick), true);
});

test('1 Jan and 14 Jan: inside the window, everything on, the card counts down', () => {
  assert.equal(premiumExtrasOn(false, duringWindow), true);
  assert.equal(trialNoticeStage(duringWindow, { now: JAN1 + HOUR }), 'start');
  assert.equal(trialNoticeStage(duringWindow, { now: JAN1 + 13 * 24 * HOUR + HOUR }), 'today');
  assert.equal(freePlanAccess(duringWindow).games, 'full');
  assert.equal(inThemeTrial(false, duringWindow, true), true);
  assert.equal(premiumLooksOn(false, duringWindow), true);
});

test('15 Jan with no pick: Movies and TV kept, the rest read-only, extras ended, no card', () => {
  assert.equal(premiumExtrasOn(false, jan15NoPick), false);
  assert.equal(premiumExtrasStatus(false, jan15NoPick), 'ended');
  assert.equal(freePlanAccess(jan15NoPick).screen, 'full');
  assert.notEqual(freePlanAccess(jan15NoPick).books, 'full');
  assert.equal(trialNoticeStage(jan15NoPick, { now: JAN1 + 14 * 24 * HOUR + HOUR }), null);
});

test('lists: more than five in the 14 days; after them the lists stay but no new one past five', () => {
  assert.equal(canCreateCustomList(FREE_CUSTOM_LIST_CAP, inTrial), true);
  assert.equal(canCreateCustomList(12, inTrial), true);
  assert.equal(canCreateCustomList(FREE_CUSTOM_LIST_CAP, afterTrial), false);
  assert.equal(canCreateCustomList(12, afterTrial), false);
  // Under five is free either way.
  assert.equal(canCreateCustomList(FREE_CUSTOM_LIST_CAP - 1, afterTrial), true);
  // Not known yet holds the free five; the database is the authority on the save.
  assert.equal(canCreateCustomList(FREE_CUSTOM_LIST_CAP, premiumExtrasOn(null, null)), false);
});

test('pinned shelves: shown in the 14 days; after them hidden, and the saved pins untouched', () => {
  const layout = normalizeHomeLayout({ pins: [{ kind: 'watchlist', id: 'watchlist' }, { kind: 'list', id: 'l1' }] });
  const exists = () => true;
  assert.equal(visibleHomePins(layout, { premium: inTrial === true, exists, pinsOn: true }).length, 2);
  assert.deepEqual(visibleHomePins(layout, { premium: afterTrial === true, exists, pinsOn: true }), []);
  assert.equal(layout.pins.length, 2);
  // Premium after the 14 days brings them back as they were.
  assert.equal(visibleHomePins(layout, { premium: premiumExtrasOn(false, member) === true, exists, pinsOn: true }).length, 2);
});

// Each surface that gates a Premium feature, and what it must read.
const GATES = [
  // web
  ['apps/web/src/App.jsx', /ArtworkProvider[^>]*premium=\{premiumExtras === true\}/, 'custom artwork shows'],
  ['apps/web/src/App.jsx', /usePersonAlertsRunner\(\{[^}]*premium: premiumExtras/, 'person alerts run'],
  ['apps/web/src/components/useCustomizeArtwork.jsx', /premiumExtras !== true/, 'customize artwork opens'],
  ['apps/web/src/components/SmartListSection.jsx', /premiumExtras === true/, 'smart list roll-up'],
  ['apps/web/src/components/CollectionFilms.jsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/web/src/components/stageB/LibraryStageB.jsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/web/src/components/stageB/SearchStageB.jsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/web/src/components/stageB/SmartListStageB.jsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/web/src/components/stageB/HomeShelvesStageB.jsx', /premiumExtras === true/, 'pinned shelves'],
  ['apps/web/src/hooks/useFollowPerson.jsx', /premiumExtras === false/, 'follow'],
  ['apps/web/src/pages/PeopleYouFollow.jsx', /premiumExtras === false/, 'people you follow'],
  ['apps/web/src/components/stageB/SettingsStageB.jsx', /premium: premiumExtras === true/, 'following row'],
  ['apps/web/src/components/EpisodeAlertsCard.jsx', /premiumExtras === true/, 'calendar feed on a title'],
  ['apps/web/src/components/SettingsView.jsx', /extrasOn = premiumExtras === true/, 'calendar feed in Settings'],
  ['apps/web/src/components/PremiumAlertButtons.jsx', /knownFree = premiumExtras === false/, 'season alert toggle'],
  // iPhone
  ['apps/mobile/contexts/AppDataContext.tsx', /ArtworkProvider[^>]*premium=\{premiumExtras === true\}/, 'custom artwork shows'],
  ['apps/mobile/components/people/PersonAlertsRunner.tsx', /premium: premiumExtras/, 'person alerts run'],
  ['apps/mobile/components/ArtworkSheet.tsx', /premiumExtras !== true/, 'customize artwork opens'],
  ['apps/mobile/app/(app)/person/[personId].tsx', /premiumExtras === true/, 'customize artwork on a person'],
  ['apps/mobile/components/stageB/TitleStageB.tsx', /premiumExtras === true/, 'customize artwork on a title'],
  ['apps/mobile/components/smart/SmartListView.tsx', /premiumExtras === true/, 'smart list roll-up'],
  ['apps/mobile/components/CollectionFilms.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/CuratedLists.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/MediaPanel.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/stageB/DescribeMatchesStageB.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/stageB/LibraryStageB.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/stageB/SmartListStageB.tsx', /canCreateCustomList\([^)]*premiumExtras\)/, 'list cap'],
  ['apps/mobile/components/stageB/LibraryStageB.tsx', /premium = premiumExtras === true/, 'pin from Library'],
  ['apps/mobile/components/stageB/HomeShelvesStageB.tsx', /premium = premiumExtras === true/, 'pinned shelves'],
  ['apps/mobile/components/stageB/CustomizeHomeSheet.tsx', /premium = premiumExtras === true/, 'pinned shelves sheet'],
  ['apps/mobile/app/(app)/home-layout.tsx', /premium = premiumExtras === true/, 'pinned shelves page'],
  ['apps/mobile/components/people/HomeShelves.tsx', /premium = premiumExtras === true/, 'people shelves'],
  ['apps/mobile/components/people/useFollowPerson.tsx', /premiumExtras === false/, 'follow'],
  ['apps/mobile/app/(app)/people-you-follow.tsx', /premiumExtras === false/, 'people you follow'],
  ['apps/mobile/components/stageB/SettingsStageB.tsx', /if \(premiumExtras === true \|\| people\.follows\.length > 0\)/, 'following row'],
  ['apps/mobile/components/EpisodeAlertsCard.tsx', /premiumExtras === true/, 'calendar feed on a title'],
  ['apps/mobile/app/(app)/settings.tsx', /extrasOn = premiumExtras === true/, 'calendar feed and following in Settings'],
];

const root = fileURLToPath(new URL('../../../../', import.meta.url));

// Every app file that gates something Premium. A file here that is not in
// GATES fails the sweep below, so a new or missed gate cannot hide: it either
// asks premiumExtras (and joins GATES) or is listed in MEMBERSHIP_ONLY with the
// reason it must ask the membership itself.
const APP_DIRS = ['apps/web/src', 'apps/mobile/app', 'apps/mobile/components', 'apps/mobile/contexts', 'apps/mobile/lib'];
// Billing, the plan label, the free-plan rule, the trial notes and the
// upgrade/paywall sheets are about the membership, not a Premium feature.
// Automatic tracking is a pilot left on the membership (server RPCs too).
const MEMBERSHIP_ONLY = new Set([
  'apps/web/src/App.jsx',
  'apps/web/src/components/AppShell.jsx',
  'apps/web/src/components/FreePlanSetting.jsx',
  'apps/web/src/components/GoPremiumLink.jsx',
  'apps/web/src/components/PremiumTrialPrompt.jsx',
  'apps/web/src/components/stageB/TrialStageBNotice.jsx',
  'apps/web/src/pages/PlansPage.jsx',
  'apps/web/src/components/InsightsView.jsx',
  'apps/web/src/components/MediaItemPage.jsx',
  'apps/web/src/components/SettingsSources.jsx',
  'apps/web/src/components/stageB/AppHintCard.jsx',
  'apps/web/src/components/stageB/useProfilePageStageB.js',
  'apps/mobile/app/(app)/insights.tsx',
  'apps/mobile/components/FreePlanChoice.tsx',
  'apps/mobile/components/GoPremiumLink.tsx',
  'apps/mobile/components/MediaItemView.tsx',
  'apps/mobile/components/PremiumFirstWeek.tsx',
  'apps/mobile/components/PremiumTrialPrompt.tsx',
  'apps/mobile/components/SettingsSources.tsx',
  'apps/mobile/components/stageB/HomeTopCard.tsx',
  'apps/mobile/components/stageB/ProfileStageB.tsx',
  'apps/mobile/contexts/AppDataContext.tsx',
]);
// A gate reads the membership through one of these.
const MEMBERSHIP_READ = /isPremiumProfile\(|profile\??\.is_premium|premium\.isPremium|knownFree\s*=/;

function appFiles(dir) {
  const out = [];
  for (const entry of readdirSync(root + dir, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) { if (entry.name !== 'stories') out.push(...appFiles(rel)); }
    else if (/\.(jsx?|tsx?)$/.test(entry.name) && !/\.(stories|test)\./.test(entry.name)) out.push(rel);
  }
  return out;
}

test('no app file reads the membership for a Premium feature unless it is listed', () => {
  const gated = new Set(GATES.map(([file]) => file));
  const unlisted = APP_DIRS.flatMap(appFiles).filter((file) => {
    if (MEMBERSHIP_ONLY.has(file)) return false;
    const src = readFileSync(root + file, 'utf8');
    if (!MEMBERSHIP_READ.test(src)) return false;
    // A gate that asks premiumExtras may still show the plan label elsewhere.
    return !(gated.has(file) && /premiumExtras/.test(src));
  });
  assert.deepEqual(unlisted, [], 'each of these reads the membership: make it ask premiumExtras (and add it to GATES), or list it in MEMBERSHIP_ONLY with why');
});

test('every Premium gate on web and iPhone asks premiumExtras, not the membership', () => {
  for (const [file, pattern, what] of GATES) {
    const src = readFileSync(root + file, 'utf8');
    assert.match(src, pattern, `${file} (${what}) must ask premiumExtras (core premiumExtrasOn)`);
  }
  // The list cap takes the rule's answer, never a profile.
  for (const [file] of GATES) {
    const src = readFileSync(root + file, 'utf8');
    assert.doesNotMatch(src, /canCreateCustomList\([^)]*profile\)/, `${file} passes a profile to canCreateCustomList`);
  }
});

test('Plans page: the Premium card says "On for you" only once the 14 days have begun', () => {
  const src = readFileSync(root + 'apps/web/src/pages/PlansPage.jsx', 'utf8');
  assert.match(src, /premiumTrialOn = inTrial && inPremiumTrial\(plan\)/);
  assert.match(src, /\{premiumTrialOn && <span className="plan-current">\{PLANS_PAGE\.premium\.trialOn\(/);
  assert.doesNotMatch(src, /\{inTrial && <span className="plan-current">\{PLANS_PAGE\.premium\.trialOn\(/);
});

test('inPremiumTrial: false before 1 Jan, true from 1 Jan to 14 Jan, false on 15 Jan', () => {
  assert.equal(inPremiumTrial(beforeJan1), false);
  assert.equal(inPremiumTrial(duringWindow), true);
  assert.equal(inPremiumTrial(jan15NoPick), false);
});
