import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  NOTHING_AUTOMATIC, NOTHING_TO_DO, URGENT_LABELS, URGENT_PREFIX, sendUrgentEmail, urgentEmail,
} from '../../../../supabase/functions/_shared/urgentEmail.js';

// The one urgent email. Workers, edge functions and workflows all build it
// here, so its shape is checked once: the subject prefix her mail rule can
// match on, the same four lines every time, and nothing a caller passes can
// become markup or a second header.

const parts = {
  headline: 'the web app is down',
  happened: 'The web app is not loading.',
  users: 'Yes. Nobody can open the web app.',
};

test('the subject starts with "Plot Update: " and the body always has the four lines, in order', () => {
  const { subject, html, text } = urgentEmail(parts);
  assert.equal(URGENT_PREFIX, 'Plot Update: ');
  assert.equal(subject, 'Plot Update: the web app is down');
  const order = [URGENT_LABELS.happened, URGENT_LABELS.users, URGENT_LABELS.automatic, URGENT_LABELS.todo];
  for (const body of [html, text]) {
    const at = order.map((label) => body.indexOf(`${label}:`));
    assert.ok(at.every((i) => i >= 0), 'every line is present');
    assert.deepEqual([...at].sort((a, b) => a - b), at, 'in the same order every time');
  }
  // Left out by the caller, they still say something rather than vanish.
  assert.ok(text.includes(`${URGENT_LABELS.automatic}: ${NOTHING_AUTOMATIC}`));
  assert.ok(text.includes(`${URGENT_LABELS.todo}: ${NOTHING_TO_DO}`));
});

test('what a caller passes is escaped, and can never add a line to the subject', () => {
  const { subject, html } = urgentEmail({
    ...parts,
    headline: 'bad\r\nBcc: someone@example.com',
    happened: '<script>alert(1)</script> & "quotes"',
    detail: "<img src=x onerror='y'>",
  });
  assert.doesNotMatch(subject, /[\r\n]/);
  assert.ok(!html.toLowerCase().includes('<script') && !html.toLowerCase().includes('<img'), 'no tag from a caller survives');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;quotes&quot;/);
});

test('the link is shown only when it is https', () => {
  assert.match(urgentEmail({ ...parts, link: 'https://github.com/x/y/actions/runs/1', linkLabel: 'Open the run' }).html, /<a href="https:\/\/github\.com\/x\/y\/actions\/runs\/1">Open the run<\/a>/);
  for (const bad of ['javascript:alert(1)', 'http://example.com', 'not a url', '']) {
    assert.doesNotMatch(urgentEmail({ ...parts, link: bad }).html, /<a /, bad);
  }
});

test('the three things every urgent email must say are required', () => {
  for (const missing of ['headline', 'happened', 'users']) {
    assert.throws(() => urgentEmail({ ...parts, [missing]: ' ' }), new RegExp(missing));
  }
});

test('the labels and fallbacks follow the copy rules (no em or en dashes)', () => {
  for (const s of [...Object.values(URGENT_LABELS), NOTHING_AUTOMATIC, NOTHING_TO_DO, URGENT_PREFIX]) {
    assert.doesNotMatch(s, /[\u2013\u2014]/);
  }
});

test('sendUrgentEmail posts once to Resend and never throws', async () => {
  const calls = [];
  const ok = async (url, init) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); };
  const config = { apiKey: 're_test', from: 'Plot <hello@theplot.tv>', to: 'ops@example.com' };
  assert.deepEqual(await sendUrgentEmail(config, parts, ok), { sent: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.to, ['ops@example.com']);
  assert.equal(body.subject, 'Plot Update: the web app is down');
  assert.ok(body.html && body.text);

  const quiet = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await sendUrgentEmail(config, parts, async () => new Response('no', { status: 401 })), { sent: false, error: 'resend 401' });
    assert.deepEqual(await sendUrgentEmail(config, parts, async () => { throw new Error('network'); }), { sent: false, error: 'resend unreachable' });
    assert.deepEqual(await sendUrgentEmail({ ...config, apiKey: '' }, parts, ok), { sent: false, error: 'mail settings missing' });
  } finally {
    console.error = quiet;
  }
  assert.equal(calls.length, 1, 'nothing is posted without a key');
});

test('.github/scripts/urgent-email.sh renders the same email (dry run)', () => {
  const script = fileURLToPath(new URL('../../../../.github/scripts/urgent-email.sh', import.meta.url));
  const out = execFileSync('bash', [script], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      URGENT_DRY_RUN: '1',
      URGENT_HEADLINE: parts.headline,
      URGENT_HAPPENED: parts.happened,
      URGENT_USERS: parts.users,
      RUN_URL: 'https://github.com/savblack/PLOT/actions/runs/1',
    },
  });
  const expected = urgentEmail({ ...parts, link: 'https://github.com/savblack/PLOT/actions/runs/1', linkLabel: 'Open the run on GitHub' });
  assert.equal(out.trim(), `Subject: ${expected.subject}\n\n${expected.text}`);
});
