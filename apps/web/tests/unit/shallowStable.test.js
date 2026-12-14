import test from 'node:test';
import assert from 'node:assert/strict';

import { shallowSame } from '../../src/hooks/useShallowStable.js';

/* App.jsx keeps a data hook's result as the same object while every field in
   it is unchanged, so the app context does not hand every reader a new value
   on each render. The comparison must never call two results the same when a
   field differs: that would show a reader stale data. */

test('same fields holding the same values are the same', () => {
  const items = [1, 2];
  const add = () => {};
  assert.equal(shallowSame({ items, loading: false, add }, { items, loading: false, add }), true);
});

test('any changed field makes them different', () => {
  const items = [1, 2];
  const add = () => {};
  assert.equal(shallowSame({ items, add }, { items: [1, 2], add }), false, 'a new array with equal contents is a change');
  assert.equal(shallowSame({ items, add }, { items, add: () => {} }), false, 'a new function is a change');
  assert.equal(shallowSame({ items, loading: true }, { items, loading: false }), false);
});

test('an added or removed field makes them different', () => {
  assert.equal(shallowSame({ a: 1 }, { a: 1, b: undefined }), false);
  assert.equal(shallowSame({ a: 1, b: undefined }, { a: 1 }), false);
  assert.equal(shallowSame({ a: undefined }, { b: undefined }), false);
});

test('NaN equals itself, and nothing equals a missing object', () => {
  assert.equal(shallowSame({ n: NaN }, { n: NaN }), true);
  assert.equal(shallowSame(null, {}), false);
  assert.equal(shallowSame({}, undefined), false);
  assert.equal(shallowSame(null, null), true);
});
