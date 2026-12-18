import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { admitVisitor, takeDbToken, guardFrom, VISITOR_PAUSE_MS, _resetGuardsForTest } from './loadGuard.js';

/** A stand-in for the TITLE_GUARD service binding. */
function fakeGuard({ visitor = () => true, budget = () => true, fail = false } = {}) {
  const calls = [];
  return {
    calls,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      calls.push(path);
      if (fail === 'throw') throw new Error('guard down');
      if (fail) return new Response('', { status: 503 });
      if (path === '/visitor') return Response.json({ allowed: visitor(request.headers.get('x-plot-client-ip')) });
      const granted = budget();
      return Response.json({ granted, retryAfter: granted ? 0 : 30 });
    },
  };
}

const visit = (ip) => new Request('https://theplot.tv/movie/x-1', ip ? { headers: { 'CF-Connecting-IP': ip } } : {});

beforeEach(() => _resetGuardsForTest());

test('guardFrom: the binding when it can fetch, else null', () => {
  assert.equal(guardFrom(undefined), null);
  assert.equal(guardFrom({ TITLE_GUARD: {} }), null);
  const guard = fakeGuard();
  assert.equal(guardFrom({ TITLE_GUARD: guard }), guard);
});

test('admitVisitor lets everyone through without the binding or an address', async () => {
  assert.equal(await admitVisitor({}, visit('203.0.113.9')), true);
  const guard = fakeGuard({ visitor: () => false });
  assert.equal(await admitVisitor({ TITLE_GUARD: guard }, visit()), true);
  assert.equal(guard.calls.length, 0);
});

test('a limited visitor is refused here for ten minutes without asking again', async () => {
  const guard = fakeGuard({ visitor: (ip) => ip !== '203.0.113.9' });
  const env = { TITLE_GUARD: guard };
  assert.equal(await admitVisitor(env, visit('203.0.113.9'), 1000), false);
  assert.equal(await admitVisitor(env, visit('203.0.113.9'), 1000 + VISITOR_PAUSE_MS - 1), false);
  assert.equal(guard.calls.length, 1);
  // Someone else is not affected.
  assert.equal(await admitVisitor(env, visit('198.51.100.4'), 2000), true);
  // After the pause the guard is asked again.
  await admitVisitor(env, visit('203.0.113.9'), 1000 + VISITOR_PAUSE_MS);
  assert.equal(guard.calls.filter((p) => p === '/visitor').length, 3);
});

test('a guard that errors or is down never blocks a visitor', async () => {
  for (const fail of [true, 'throw']) {
    _resetGuardsForTest();
    assert.equal(await admitVisitor({ TITLE_GUARD: fakeGuard({ fail }) }, visit('203.0.113.9')), true);
  }
});

test('a closed database budget stays closed here until its minute ends', async () => {
  let open = false;
  const guard = fakeGuard({ budget: () => open });
  const env = { TITLE_GUARD: guard };
  assert.equal(await takeDbToken(env, 1000), false);
  open = true;
  // retryAfter was 30 s: no call, still closed.
  assert.equal(await takeDbToken(env, 30_999), false);
  assert.equal(guard.calls.length, 1);
  assert.equal(await takeDbToken(env, 31_000), true);
  assert.equal(guard.calls.length, 2);
});

test('takeDbToken goes ahead without the binding or when the guard fails', async () => {
  assert.equal(await takeDbToken(undefined), true);
  for (const fail of [true, 'throw']) {
    _resetGuardsForTest();
    assert.equal(await takeDbToken({ TITLE_GUARD: fakeGuard({ fail }) }), true);
  }
});
