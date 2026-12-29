// Every page behind a pivot-cut switch (@plot/core/features.js) must send an
// old link Home on both apps while the switch is off. Neither router can be
// loaded under node:test, so this reads the source: a route added back without
// its switch, or a screen that loses its redirect, fails here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

const WEB_ROUTES = [
  ['u/:username', 'PUBLIC_PROFILES_ENABLED'],
  ['u/:username/history', 'PUBLIC_PROFILES_ENABLED'],
  ['u/:username/favourites', 'PUBLIC_PROFILES_ENABLED'],
  ['u/:username/lists', 'PUBLIC_PROFILES_ENABLED'],
  ['insights', 'INSIGHTS_ENABLED'],
  ['person/:personId', 'TALENT_PAGES_ENABLED'],
  ['browse', 'BROWSE_ENABLED'],
  ['settings/themes', 'CUSTOM_LOOKS_ENABLED'],
  ['your-people', 'FOLLOWS_ENABLED'],
  ['settings/people', 'PERSON_ALERTS_ENABLED'],
];

test('web: each hidden page is routed through its switch, and off means Home', () => {
  const router = read('apps/web/src/router.jsx');
  assert.match(router, /const gated = \(on, el\) => \(on \? wrap\(el\) : <Navigate to="\/home" replace \/>\);/);
  for (const [path, flag] of WEB_ROUTES) {
    const line = router.split('\n').find(l => l.includes(`path: '${path}',`));
    assert.ok(line, `route ${path}`);
    assert.ok(line.includes(`gated(${flag},`), `${path} is gated by ${flag}`);
  }
  // New Releases is For You's New chip now: its old address opens it there.
  assert.ok(router.includes("path: 'new-releases', element: <Navigate to=\"/for-you?filter=new\" replace />"));
  assert.ok(router.includes("path: 'requests', element: <Navigate to={FOLLOWS_ENABLED ? '/notifications' : '/home'} replace />"));
});

const MOBILE_SCREENS = [
  ['insights.tsx', 'INSIGHTS_ENABLED'],
  ['browse.tsx', 'BROWSE_ENABLED'],
  ['person/[personId].tsx', 'TALENT_PAGES_ENABLED'],
  ['u/[username]/index.tsx', 'PUBLIC_PROFILES_ENABLED'],
  ['profile-section.tsx', 'PUBLIC_PROFILES_ENABLED'],
  ['your-people.tsx', 'FOLLOWS_ENABLED'],
  ['people-you-follow.tsx', 'PERSON_ALERTS_ENABLED'],
  ['requests.tsx', 'FOLLOWS_ENABLED'],
  ['themes.tsx', 'CUSTOM_LOOKS_ENABLED'],
  ['app-icon.tsx', 'CUSTOM_LOOKS_ENABLED'],
];

test('iPhone: each hidden screen redirects Home while its switch is off', () => {
  for (const [file, flag] of MOBILE_SCREENS) {
    const source = read(`apps/mobile/app/(app)/${file}`);
    // Your own page (the /profile tab on Stage B) stays open while public profiles are off.
    const ownPageException = flag === 'PUBLIC_PROFILES_ENABLED' && source.includes(`if (!${flag} && !ownPage) return <Redirect href="/(app)" />;`);
    assert.ok(ownPageException || source.includes(`if (!${flag}) return <Redirect href="/(app)" />;`), `${file} redirects on ${flag}`);
  }
  // New Releases is For You's New chip now: the old route opens it there.
  assert.ok(read('apps/mobile/app/(app)/new-releases.tsx').includes("<Redirect href={'/(app)/for-you?filter=new' as Href} />"));
  // The static /profile route reuses the profile screen, so it inherits the redirect.
  assert.match(read('apps/mobile/app/(app)/profile.tsx'), /import ProfileScreen from '\.\/u\/\[username\]';/);
});

test('both apps refuse to draw the upgrade sheet for a hidden feature', () => {
  assert.ok(read('apps/web/src/components/stageB/PaywallStageB.jsx').includes('upgradeReasonAllowed(reason) &&'));
  assert.ok(read('apps/mobile/components/UpgradeSheet.tsx').includes('if (!upgradeReasonAllowed(props.reason)) return null;'));
});
