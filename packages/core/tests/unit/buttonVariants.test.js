import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON_VARIANTS, BUTTON_SIZES, buttonClassName } from '../../buttonVariants.js';

test('five variants and two sizes, nothing else', () => {
  assert.deepEqual([...BUTTON_VARIANTS], ['primary', 'secondary', 'outline', 'text', 'danger']);
  assert.deepEqual([...BUTTON_SIZES], ['regular', 'compact']);
});

test('buttonClassName maps a variant and size to the .btn family', () => {
  assert.equal(buttonClassName(), 'btn btn-secondary');
  assert.equal(buttonClassName({ variant: 'primary' }), 'btn btn-primary');
  assert.equal(buttonClassName({ variant: 'text', size: 'compact' }), 'btn btn-text btn-sm');
  assert.equal(buttonClassName({ variant: 'danger', className: 'ss-remove' }), 'btn btn-danger ss-remove');
});

test('an unknown variant draws as secondary, never unstyled', () => {
  // @ts-expect-error deliberately wrong
  assert.equal(buttonClassName({ variant: 'ink' }), 'btn btn-secondary');
});
