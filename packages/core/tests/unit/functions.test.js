import assert from 'node:assert/strict';
import test from 'node:test';

import { edgeFunctionUrl } from '../../functions.js';
import { configure } from '../../config.js';

// callAuthenticatedFunction is a thin network wrapper (an authenticated POST +
// error-body parsing) with no fetch injection seam. Only its error shape is
// covered, by swapping globalThis.fetch; the rest is edgeFunctionUrl.

test.afterEach(() => {
  configure({ supabaseUrl: '' });
});

test('edgeFunctionUrl returns null without a configured supabaseUrl or a name', () => {
  assert.equal(edgeFunctionUrl('my-func'), null);
  configure({ supabaseUrl: 'https://proj.supabase.co' });
  assert.equal(edgeFunctionUrl(''), null);
  assert.equal(edgeFunctionUrl(null), null);
});

test('edgeFunctionUrl builds the functions/v1 URL for the configured project', () => {
  configure({ supabaseUrl: 'https://proj.supabase.co' });
  assert.equal(edgeFunctionUrl('my-func'), 'https://proj.supabase.co/functions/v1/my-func');
});

test('edgeFunctionUrl normalizes a supabaseUrl with trailing slashes', () => {
  configure({ supabaseUrl: 'https://proj.supabase.co///' });
  assert.equal(edgeFunctionUrl('my-func'), 'https://proj.supabase.co/functions/v1/my-func');
});

test('edgeFunctionUrl appends query params, keeping falsy-but-defined values and dropping only null/undefined', () => {
  configure({ supabaseUrl: 'https://proj.supabase.co' });
  const url = edgeFunctionUrl('my-func', { a: 1, b: 'x', c: null, d: undefined, e: 0, f: '', g: false });
  assert.equal(url, 'https://proj.supabase.co/functions/v1/my-func?a=1&b=x&e=0&f=&g=false');
});

test('callAuthenticatedFunction puts the HTTP status and the answer\'s code on the error', async () => {
  configure({ supabaseUrl: 'https://proj.supabase.co' });
  const { callAuthenticatedFunction } = await import('../../functions.js');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Read-only', code: 'screen_read_only' }), { status: 403 });
  try {
    await assert.rejects(callAuthenticatedFunction('trakt-sync', { access_token: 't' }, { action: 'sync' }), (error) => {
      assert.equal(error.message, 'Read-only');
      assert.equal(error.status, 403);
      assert.equal(error.code, 'screen_read_only');
      return true;
    });
    globalThis.fetch = async () => new Response('gateway down', { status: 502 });
    await assert.rejects(callAuthenticatedFunction('trakt-sync', { access_token: 't' }), (error) => {
      assert.equal(error.message, 'gateway down');
      assert.equal(error.status, 502);
      assert.equal('code' in error, false);
      return true;
    });
  } finally {
    globalThis.fetch = realFetch;
  }
});
