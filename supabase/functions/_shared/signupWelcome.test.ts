import { sendSignupWelcome } from './signupWelcome.ts';
import { decodeEmailParam, verifyUnsubscribeToken } from './emailUnsubscribe.js';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** A pretend Brevo: `contact` is what the lookup returns (null for 404). */
function fakeBrevo(contact: Record<string, unknown> | null, statuses: { lookup?: number; send?: number; record?: number } = {}) {
  const calls: Call[] = [];
  const signals = new Set<AbortSignal>();
  const fetchImpl = (input: string, init?: RequestInit) => {
    const path = new URL(input).pathname.replace('/v3', '');
    const method = init?.method ?? 'GET';
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (!init?.signal) throw new Error('every Brevo request needs a timeout');
    signals.add(init.signal);
    if (method === 'GET') {
      const status = statuses.lookup ?? (contact ? 200 : 404);
      return Promise.resolve(new Response(JSON.stringify(contact ?? {}), { status }));
    }
    if (path === '/smtp/email') return Promise.resolve(new Response('{}', { status: statuses.send ?? 201 }));
    return Promise.resolve(new Response(null, { status: statuses.record ?? 204 }));
  };
  return { calls, signals, fetchImpl };
}

const unsubscribe = { secret: 's3cret', functionUrl: 'https://example.supabase.co/functions/v1/email-preferences', appUrl: 'https://app.example.com' };
const args = { apiKey: 'key', templateId: '15', email: 'reader@example.com', unsubscribe };

Deno.test('the signup welcome is off until its template id is set', async () => {
  for (const off of [{ ...args, templateId: undefined }, { ...args, templateId: '' }, { ...args, templateId: 'x' }, { ...args, apiKey: undefined }, { ...args, email: '' }]) {
    const brevo = fakeBrevo({});
    equal(await sendSignupWelcome({ ...off, fetchImpl: brevo.fetchImpl }), { result: 'off' });
    equal(brevo.calls.length, 0);
  }
});

Deno.test('a new account gets the welcome, then "welcome" is recorded for the daily Worker', async () => {
  const brevo = fakeBrevo({ emailBlacklisted: false, attributes: {} });
  equal(await sendSignupWelcome({ ...args, fetchImpl: brevo.fetchImpl }), { result: 'sent' });
  equal(brevo.calls.map((c) => `${c.method} ${c.path}`), ['GET /contacts/reader%40example.com', 'POST /smtp/email', 'POST /contacts']);
  const { params: _params, headers: _headers, ...sent } = brevo.calls[1].body ?? {};
  equal(sent, { templateId: 15, to: [{ email: 'reader@example.com' }], tags: ['lifecycle_welcome'] });
  equal(brevo.calls[2].body, { email: 'reader@example.com', updateEnabled: true, attributes: { LIFECYCLE_SENT: 'welcome' } });
  // One deadline for all three.
  equal(brevo.signals.size, 1);
});

Deno.test('the record keeps any steps already there', async () => {
  const brevo = fakeBrevo({ attributes: { LIFECYCLE_SENT: 'day30' } });
  await sendSignupWelcome({ ...args, fetchImpl: brevo.fetchImpl });
  equal(brevo.calls[2].body?.attributes, { LIFECYCLE_SENT: 'day30,welcome' });
});

Deno.test('a webhook delivered twice, and an unsubscribed address, are not emailed', async () => {
  const twice = fakeBrevo({ attributes: { LIFECYCLE_SENT: 'welcome' } });
  equal(await sendSignupWelcome({ ...args, fetchImpl: twice.fetchImpl }), { result: 'already-sent' });
  equal(twice.calls.length, 1);
  const gone = fakeBrevo({ emailBlacklisted: true, attributes: {} });
  equal(await sendSignupWelcome({ ...args, fetchImpl: gone.fetchImpl }), { result: 'unsubscribed' });
  equal(gone.calls.length, 1);
});

Deno.test('a contact Brevo does not have yet is still welcomed', async () => {
  const brevo = fakeBrevo(null);
  equal(await sendSignupWelcome({ ...args, fetchImpl: brevo.fetchImpl }), { result: 'sent' });
});

Deno.test('Brevo being down never throws, and a failed send records nothing so the Worker can send it', async () => {
  const down = fakeBrevo({}, { lookup: 503 });
  equal(await sendSignupWelcome({ ...args, fetchImpl: down.fetchImpl }), { result: 'failed', detail: 'contact lookup 503' });
  equal(down.calls.length, 1);

  const refused = fakeBrevo({ attributes: {} }, { send: 400 });
  equal(await sendSignupWelcome({ ...args, fetchImpl: refused.fetchImpl }), { result: 'failed', detail: 'send 400' });
  equal(refused.calls.some((c) => c.path === '/contacts' && c.method === 'POST'), false);

  const unrecorded = fakeBrevo({ attributes: {} }, { record: 500 });
  equal(await sendSignupWelcome({ ...args, fetchImpl: unrecorded.fetchImpl }), { result: 'sent-not-recorded', detail: 'record 500' });

  const broken = () => Promise.reject(new DOMException('timed out', 'TimeoutError'));
  equal(await sendSignupWelcome({ ...args, fetchImpl: broken }), { result: 'failed', detail: 'TimeoutError' });
});

Deno.test('without the secret no welcome is sent, because it would have no way out', async () => {
  const brevo = fakeBrevo({ attributes: {} });
  const result = await sendSignupWelcome({ ...args, unsubscribe: undefined, fetchImpl: brevo.fetchImpl });
  equal(result.result, 'failed');
  equal(brevo.calls.length, 0);
});

Deno.test('the welcome carries the signed Unsubscribe link and a one-click header', async () => {
  const brevo = fakeBrevo({ attributes: {} });
  equal(await sendSignupWelcome({ ...args, fetchImpl: brevo.fetchImpl }), { result: 'sent' });
  const body = brevo.calls[1].body as { params: Record<string, string>; headers: Record<string, string> };
  const page = new URL(body.params.UNSUBSCRIBE_URL);
  equal(page.origin + page.pathname, 'https://app.example.com/email/unsubscribe');
  equal(decodeEmailParam(page.searchParams.get('e') ?? ''), 'reader@example.com');
  equal(await verifyUnsubscribeToken('s3cret', 'reader@example.com', page.searchParams.get('t') ?? ''), true);
  equal(body.headers['List-Unsubscribe'], `<https://example.supabase.co/functions/v1/email-preferences${page.search}>`);
  equal(body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});
