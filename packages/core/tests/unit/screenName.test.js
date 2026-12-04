// Covers screen naming and de-duplication in apps/mobile/lib/screenName.js.
// Like the sessionCipher tests, it lives here because the module has no React
// Native imports and runs under node --test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  screenNameFromSegments,
  createScreenTracker,
  RESUME_AFTER_MS,
} from '../../../../apps/mobile/lib/screenName.js';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../../apps/mobile/app');

// --- screenNameFromSegments --------------------------------------------------

test('Home is /home, with or without the index segment', () => {
  assert.equal(screenNameFromSegments(['(app)']), '/home');
  assert.equal(screenNameFromSegments(['(app)', 'index']), '/home');
});

test('tab and stack screens drop the (app) group', () => {
  assert.equal(screenNameFromSegments(['(app)', 'calendar']), '/calendar');
  assert.equal(screenNameFromSegments(['(app)', 'my-lists']), '/my-lists');
  assert.equal(screenNameFromSegments(['onboarding', 'seed']), '/onboarding/seed');
});

test('the auth group keeps its name so sign-in is not Home', () => {
  assert.equal(screenNameFromSegments(['(auth)']), '/auth');
  assert.equal(screenNameFromSegments(['(auth)', 'callback']), '/auth/callback');
});

test('dynamic segments stay as the placeholder', () => {
  assert.equal(screenNameFromSegments(['(app)', 'u', '[username]']), '/u/[username]');
  assert.equal(screenNameFromSegments(['(app)', 'u', '[username]', 'index']), '/u/[username]');
  assert.equal(screenNameFromSegments(['(app)', 'person', '[personId]']), '/person/[personId]');
  assert.equal(screenNameFromSegments(['(app)', 'smart-list', '[id]']), '/smart-list/[id]');
  assert.equal(screenNameFromSegments(['docs', '[...rest]']), '/docs/[...rest]');
});

test('redirect-only routes are not screens', () => {
  assert.equal(screenNameFromSegments(['list']), null);
  assert.equal(screenNameFromSegments(['save']), null);
  assert.equal(screenNameFromSegments(['+not-found']), null);
});

test('anything that is not a route-file segment fails closed', () => {
  assert.equal(screenNameFromSegments(['(app)', 'search?q=dune']), '/[unknown]');
  assert.equal(screenNameFromSegments(['(app)', 'u', 'Sam.Smith@example.com']), '/u/[unknown]');
  assert.equal(screenNameFromSegments(['(app)', 'u', 'has space']), '/u/[unknown]');
  assert.equal(screenNameFromSegments(['(app)', 'a/b']), '/[unknown]');
});

test('no segments array is no screen', () => {
  assert.equal(screenNameFromSegments(null), null);
  assert.equal(screenNameFromSegments(undefined), null);
});

// Every route file in apps/mobile/app, as the segments expo-router reports for
// it. Guards the two things a new route could break without anyone noticing:
// a name that is not a clean pattern, and two screens sharing one name.
function routeFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) routeFiles(full, out);
    else if (/\.(tsx|ts|jsx|js)$/.test(entry) && !/^_layout\./.test(entry)) out.push(full);
  }
  return out;
}

test('every mobile route maps to a clean, unique pattern', () => {
  const files = routeFiles(APP_DIR);
  assert.ok(files.length > 10, 'expected to find the mobile route files');
  const seen = new Map();
  for (const file of files) {
    const route = relative(APP_DIR, file).replace(/\.(tsx|ts|jsx|js)$/, '');
    const name = screenNameFromSegments(route.split(sep));
    if (name === null) continue;
    assert.match(name, /^\/[a-z0-9-]+(\/([a-z0-9-]+|\[[A-Za-z0-9_]+\]))*$/, `${route} gave ${name}`);
    assert.ok(!seen.has(name), `${route} and ${seen.get(name)} both map to ${name}`);
    seen.set(name, route);
  }
  for (const expected of ['/home', '/auth', '/onboarding/seed', '/u/[username]', '/person/[personId]', '/smart-list/[id]']) {
    assert.ok(seen.has(expected), `missing ${expected}`);
  }
});

// --- createScreenTracker -----------------------------------------------------

function harness() {
  const sent = [];
  let clock = 1_000_000;
  const tracker = createScreenTracker({ send: name => sent.push(name), now: () => clock });
  return { sent, tracker, advance: ms => { clock += ms; } };
}

test('sends once per screen, not per call', () => {
  const { sent, tracker } = harness();
  tracker.view('/home');
  tracker.view('/home');
  tracker.view('/home');
  assert.deepEqual(sent, ['/home']);
});

test('sends on each change of screen, including a return', () => {
  const { sent, tracker } = harness();
  tracker.view('/home');
  tracker.view('/calendar');
  tracker.view('/home');
  assert.deepEqual(sent, ['/home', '/calendar', '/home']);
});

test('ignores a missing name and keeps the last screen', () => {
  const { sent, tracker } = harness();
  tracker.view(null);
  tracker.view('/home');
  tracker.view(null);
  tracker.view(undefined);
  tracker.view('/home');
  assert.deepEqual(sent, ['/home']);
});

test('another profile under the same pattern is the same screen', () => {
  const { sent, tracker } = harness();
  tracker.view(screenNameFromSegments(['(app)', 'u', '[username]']));
  tracker.view(screenNameFromSegments(['(app)', 'u', '[username]', 'index']));
  assert.deepEqual(sent, ['/u/[username]']);
});

test('a short trip to the background sends nothing', () => {
  const { sent, tracker, advance } = harness();
  tracker.view('/home');
  tracker.background();
  advance(RESUME_AFTER_MS - 1);
  tracker.foreground();
  assert.deepEqual(sent, ['/home']);
});

test('returning after the session window sends the current screen once', () => {
  const { sent, tracker, advance } = harness();
  tracker.view('/calendar');
  tracker.background();
  advance(RESUME_AFTER_MS);
  tracker.foreground();
  tracker.foreground();
  tracker.view('/calendar');
  assert.deepEqual(sent, ['/calendar', '/calendar']);
});

test('repeated background signals keep the first timestamp', () => {
  const { sent, tracker, advance } = harness();
  tracker.view('/home');
  tracker.background();
  advance(RESUME_AFTER_MS - 1);
  tracker.background();
  advance(1);
  tracker.foreground();
  assert.deepEqual(sent, ['/home', '/home']);
});

test('foreground with no screen yet, or no background, sends nothing', () => {
  const { sent, tracker, advance } = harness();
  tracker.background();
  advance(RESUME_AFTER_MS * 2);
  tracker.foreground();
  tracker.view('/home');
  tracker.foreground();
  assert.deepEqual(sent, ['/home']);
});
