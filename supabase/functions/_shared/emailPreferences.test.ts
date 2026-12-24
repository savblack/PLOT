import { handleEmailPreferences, type EmailPreferencesDeps } from './emailPreferences.ts';
import { encodeEmailParam, unsubscribeLinks, unsubscribeToken } from './emailUnsubscribe.js';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const SECRET = 'test-secret';
const FN = 'https://example.supabase.co/functions/v1/email-preferences';

function deps(over: Partial<EmailPreferencesDeps> = {}) {
  const calls: string[] = [];
  const logs: string[] = [];
  const d: EmailPreferencesDeps = {
    secret: SECRET,
    appUrl: 'https://app.example.com',
    setBrevoOptOut: (email) => { calls.push(`brevo ${email}`); return Promise.resolve(true); },
    setProfileOptOut: (email) => { calls.push(`profile ${email}`); return Promise.resolve(true); },
    log: (m) => logs.push(m),
    ...over,
  };
  return { d, calls, logs };
}

async function linkFor(email: string) {
  return new URL((await unsubscribeLinks({ secret: SECRET, email, functionUrl: FN, appUrl: 'https://app.example.com' })).oneClickUrl);
}

Deno.test('a GET never unsubscribes: it sends the reader to the page that asks', async () => {
  const { d, calls } = deps();
  const url = await linkFor('reader@example.com');
  const result = await handleEmailPreferences('GET', url, d);
  equal(result.status, 302);
  equal((result as { location: string }).location, `https://app.example.com/email/unsubscribe${url.search}`);
  equal(calls, []);
});

Deno.test('a signed POST turns tips off in Brevo and on the profile, for the lowercased address', async () => {
  const { d, calls } = deps();
  const result = await handleEmailPreferences('POST', await linkFor('Reader@Example.com'), d);
  equal(result, { status: 200, body: { ok: true } });
  equal(calls.sort(), ['brevo reader@example.com', 'profile reader@example.com']);
});

Deno.test('a wrong, missing or borrowed signature changes nothing', async () => {
  const other = await unsubscribeToken(SECRET, 'someone-else@example.com');
  const cases = [
    `${FN}?e=${encodeEmailParam('reader@example.com')}&t=${other}`,
    `${FN}?e=${encodeEmailParam('reader@example.com')}`,
    `${FN}?t=${other}`,
    `${FN}?e=not-base64!&t=${other}`,
    `${FN}?e=${encodeEmailParam('reader@example.com')}&t=${await unsubscribeToken('another-secret', 'reader@example.com')}`,
  ];
  for (const raw of cases) {
    const { d, calls } = deps();
    const result = await handleEmailPreferences('POST', new URL(raw), d);
    equal(result.status, 404);
    equal(calls, []);
  }
});

Deno.test('without the secret it refuses rather than guess', async () => {
  const { d, calls, logs } = deps({ secret: undefined });
  const result = await handleEmailPreferences('POST', await linkFor('reader@example.com'), d);
  equal(result.status, 503);
  equal(calls, []);
  equal(logs.length, 1);
});

Deno.test('a Brevo failure asks the reader to try again; a profile failure alone does not', async () => {
  const brevoDown = deps({ setBrevoOptOut: () => Promise.reject(new Error('Brevo 503')) });
  equal((await handleEmailPreferences('POST', await linkFor('reader@example.com'), brevoDown.d)).status, 500);
  equal(brevoDown.logs.length, 1);

  const dbDown = deps({ setProfileOptOut: () => Promise.reject(new Error('db down')) });
  equal((await handleEmailPreferences('POST', await linkFor('reader@example.com'), dbDown.d)).status, 200);
  equal(dbDown.logs.length, 1);
});

Deno.test('other methods are refused', async () => {
  const { d, calls } = deps();
  equal((await handleEmailPreferences('PUT', await linkFor('reader@example.com'), d)).status, 405);
  equal(calls, []);
});
