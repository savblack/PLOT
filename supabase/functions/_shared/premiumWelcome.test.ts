import { sendPremiumWelcome } from './premiumWelcome.ts';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** A pretend Brevo: `contact` is what the lookup returns (null for 404). */
function fakeBrevo(contact: Record<string, unknown> | null, statuses: { lookup?: number; send?: number; record?: number } = {}) {
  const calls: Call[] = [];
  const fetchImpl = (input: string, init?: RequestInit) => {
    const path = new URL(input).pathname.replace('/v3', '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (!init?.signal) throw new Error('every Brevo request needs a timeout');
    if (method === 'GET') {
      const status = statuses.lookup ?? (contact ? 200 : 404);
      return Promise.resolve(new Response(JSON.stringify(contact ?? {}), { status }));
    }
    if (path === '/smtp/email') return Promise.resolve(new Response('{}', { status: statuses.send ?? 201 }));
    return Promise.resolve(new Response(null, { status: statuses.record ?? 204 }));
  };
  return { calls, fetchImpl };
}

const args = { apiKey: 'key', templateId: '20', email: 'reader@example.com' };

Deno.test('the Premium welcome is off until its template id is set', async () => {
  for (const off of [{ ...args, templateId: undefined }, { ...args, templateId: '' }, { ...args, templateId: 'x' }, { ...args, apiKey: undefined }]) {
    const brevo = fakeBrevo({});
    equal(await sendPremiumWelcome({ ...off, fetchImpl: brevo.fetchImpl }), { result: 'off' });
    equal(brevo.calls.length, 0);
  }
});

Deno.test('a new subscriber gets the template once, then is marked Premium in Brevo', async () => {
  const brevo = fakeBrevo({ emailBlacklisted: false, attributes: {} });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: brevo.fetchImpl }), { result: 'sent' });
  equal(brevo.calls.map((c) => `${c.method} ${c.path}`), ['GET /contacts/reader%40example.com', 'POST /smtp/email', 'POST /contacts']);
  equal(brevo.calls[1].body, { templateId: 20, to: [{ email: 'reader@example.com' }], tags: ['lifecycle_premium_welcome'] });
  equal(brevo.calls[2].body, { email: 'reader@example.com', updateEnabled: true, attributes: { IS_PREMIUM: true, PREMIUM_WELCOME_SENT: true } });
});

Deno.test('an unsubscribed reader and a returning subscriber are not emailed', async () => {
  const gone = fakeBrevo({ emailBlacklisted: true, attributes: {} });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: gone.fetchImpl }), { result: 'unsubscribed' });
  equal(gone.calls.length, 1);
  const back = fakeBrevo({ emailBlacklisted: false, attributes: { PREMIUM_WELCOME_SENT: true } });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: back.fetchImpl }), { result: 'already-sent' });
  equal(back.calls.length, 1);
});

Deno.test('an account Brevo has not heard of is still welcomed', async () => {
  const brevo = fakeBrevo(null);
  equal(await sendPremiumWelcome({ ...args, fetchImpl: brevo.fetchImpl }), { result: 'sent' });
});

Deno.test('Brevo being down never throws, and nothing is sent blind', async () => {
  const down = fakeBrevo({}, { lookup: 503 });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: down.fetchImpl }), { result: 'failed', detail: 'contact lookup 503' });
  equal(down.calls.length, 1);

  const refused = fakeBrevo({ attributes: {} }, { send: 400 });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: refused.fetchImpl }), { result: 'failed', detail: 'send 400' });
  equal(refused.calls.length, 2);

  const unrecorded = fakeBrevo({ attributes: {} }, { record: 500 });
  equal(await sendPremiumWelcome({ ...args, fetchImpl: unrecorded.fetchImpl }), { result: 'sent-not-recorded', detail: 'record 500' });

  const broken = () => Promise.reject(new DOMException('timed out', 'TimeoutError'));
  equal(await sendPremiumWelcome({ ...args, fetchImpl: broken }), { result: 'failed', detail: 'TimeoutError' });

  // The email went out and the record timed out: say so, it is not a failed send.
  const slow = fakeBrevo({ attributes: {} });
  const slowRecord = (input: string, init?: RequestInit) =>
    input.endsWith('/contacts') ? Promise.reject(new DOMException('timed out', 'TimeoutError')) : slow.fetchImpl(input, init);
  equal(await sendPremiumWelcome({ ...args, fetchImpl: slowRecord }), { result: 'sent-not-recorded', detail: 'TimeoutError' });
});

Deno.test('the three requests share one deadline', async () => {
  const signals = new Set<AbortSignal>();
  const brevo = fakeBrevo({ attributes: {} });
  await sendPremiumWelcome({ ...args, fetchImpl: (input, init) => { signals.add(init!.signal!); return brevo.fetchImpl(input, init); } });
  equal(signals.size, 1);
});
