import { register } from 'node:module';

/**
 * Run this test file with books and games forced on or off, whichever way
 * MEDIA_CATALOG_ENABLED points in features.js. Core reads that constant
 * directly, so the only way to test both states is to change what the module
 * says as it loads. Test-only: nothing in the apps can reach this.
 *
 * Call it first, then load core with `await import(...)`: a static import is
 * resolved before any code runs and would read the real value. `node --test`
 * gives every test file its own process, so one file's choice never leaks
 * into another.
 *
 * @param {boolean} on
 */
export function forceCatalogSwitch(on) {
  register(new URL('./catalogSwitchHooks.js', import.meta.url), { data: { on: Boolean(on) } });
}
