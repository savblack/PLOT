import assert from 'node:assert/strict';
import test from 'node:test';
import { splitAtWordmark } from '../../wordmark.js';

test('splitAtWordmark: the lowercase brand word is where the logo goes', () => {
  assert.deepEqual(splitAtWordmark('Sign out of plot?'), {
    before: 'Sign out of', after: '?', spaceBefore: true, spaceAfter: false,
  });
  assert.deepEqual(splitAtWordmark('plot Premium'), {
    before: '', after: 'Premium', spaceBefore: false, spaceAfter: true,
  });
  assert.deepEqual(splitAtWordmark('Welcome to plot'), {
    before: 'Welcome to', after: '', spaceBefore: true, spaceAfter: false,
  });
});

test('splitAtWordmark: prose and other words are left alone', () => {
  for (const text of ['Support Plot', 'Help build Plot', 'A plotline', 'Subplots', '', null, undefined, 7]) {
    assert.equal(splitAtWordmark(text), null);
  }
});

test('splitAtWordmark: "plot" inside a username, handle or address stays text', () => {
  for (const text of ['Block plot-test-web1230a?', 'Block my-plot?', 'Block my_plot?', 'Block plot_fan?', 'Follow @plot', 'Visit plot.tv', 'Block plot2?', 'Block 2plot?']) {
    assert.equal(splitAtWordmark(text), null, text);
  }
});

test('splitAtWordmark: the standalone word still closes up to punctuation', () => {
  assert.deepEqual(splitAtWordmark('Sign out of plot.'), { before: 'Sign out of', after: '.', spaceBefore: true, spaceAfter: false });
  assert.deepEqual(splitAtWordmark("plot's picks"), { before: '', after: "'s picks", spaceBefore: false, spaceAfter: false });
  assert.deepEqual(splitAtWordmark('Welcome to plot!'), { before: 'Welcome to', after: '!', spaceBefore: true, spaceAfter: false });
});
