import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signedInStartLoaders } from '../../src/routeChunks.js';

/* A returning, signed-in visit used to fetch the sign-in check, then the app,
 * then the page, each only once the one before had run. router.jsx now asks for
 * all three at once (routeChunks.js preloadSignedInStart). These hold the two
 * ways that can go wrong: an app address the list does not know (that page
 * goes back to loading in a queue), and a public page that starts fetching
 * the whole app. */

const router = readFileSync(new URL('../../src/router.jsx', import.meta.url), 'utf8');

// In router.jsx the app shell's children are the relative paths; every public
// page is written with a leading slash.
const paths = [...router.matchAll(/\bpath:\s*'([^']+)'/g)].map(m => m[1]).filter(p => p !== '*');
const appPaths = paths.filter(p => !p.startsWith('/')).map(p => `/${p.replace(/:[A-Za-z]+/g, 'x')}`);
const publicPaths = paths.filter(p => p.startsWith('/') && p !== '/');

test('every address inside the app shell starts the shell early', () => {
  assert.ok(appPaths.length > 20, 'router.jsx parse found suspiciously few app routes');
  for (const path of appPaths) {
    assert.ok(signedInStartLoaders(path).length >= 2, `${path} is an app route that routeChunks.js APP_PATH does not list`);
  }
});

test('the public pages fetch none of the app', () => {
  assert.ok(publicPaths.includes('/login') && publicPaths.includes('/onboarding'));
  for (const path of publicPaths) {
    assert.deepEqual(signedInStartLoaders(path), [], `${path} is public and must not preload the app`);
  }
});

test('a page with its own loader is fetched along with the shell', () => {
  const shell = signedInStartLoaders('/settings');
  assert.equal(shell.length, 2);
  // `/` is sent to Home, so it starts the same three as /home.
  for (const path of ['/home', '/', '/my-lists', '/my-lists/watchlist', '/calendar', '/search']) {
    const loaders = signedInStartLoaders(path);
    assert.equal(loaders.length, 3, `${path} should also fetch its page`);
    assert.deepEqual(loaders.slice(0, 2), shell);
  }
  assert.notEqual(signedInStartLoaders('/home')[2], signedInStartLoaders('/my-lists')[2]);
  assert.notEqual(signedInStartLoaders('/my-lists')[2], signedInStartLoaders('/my-lists/watchlist')[2]);
});

test('only a browser that is already signed in starts the app early', () => {
  assert.match(router, /readCachedSession\(\)\) preloadSignedInStart\(window\.location\.pathname\);/);
  assert.equal(router.match(/preloadSignedInStart\(/g).length, 1);
});
