import test from 'node:test';
import assert from 'node:assert/strict';
import { stripComments } from '../lib/stripComments.mjs';

test('drops line and block comments, so an issue number is not read as a colour', () => {
  assert.equal(stripComments('const a = 1; // issue #1874\nconst b = 2;'), 'const a = 1; \nconst b = 2;');
  assert.equal(stripComments('/* was #d4d4d4 */ color: red;'), ' color: red;');
  assert.equal(stripComments('{/* #1874 */}<p/>'), '{}<p/>');
});

test('keeps a real colour that follows a string holding a comment opener', () => {
  const src = `<input accept="image/*" /> <i style={{ color: 'var(--x, #16a34a)' }} /> // note`;
  assert.match(stripComments(src), /#16a34a/);
});

test('keeps a URL and a colour inside a string', () => {
  assert.equal(stripComments("fetch('https://a.b/c');"), "fetch('https://a.b/c');");
  assert.match(stripComments("const c = '#ff0000'; // red"), /#ff0000/);
});

test('a stray apostrophe in text does not swallow the next line', () => {
  assert.match(stripComments("<p>Don't</p>\ncolor: #123456;"), /#123456/);
});
