import { FEEDBACK_PREFIX, feedbackEmail, feedbackSnippet } from './feedbackEmail.js';

function equal(actual: unknown, expected: unknown, what: string) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function ok(value: unknown, what: string) {
  if (!value) throw new Error(what);
}

const full = {
  kind: 'Bug report',
  message: 'The calendar shows last week.\nIt was fine yesterday.',
  signedIn: true,
  username: 'filmfan',
  email: 'fan@example.com',
  pageUrl: 'https://www.notion.so/abc',
  feedbackId: 'f-1',
};

Deno.test('the subject is "Plot Feedback: " and the start of what they wrote, on one line', () => {
  equal(FEEDBACK_PREFIX, 'Plot Feedback: ', 'prefix');
  equal(feedbackEmail(full).subject, 'Plot Feedback: The calendar shows last week. It was fine yesterday.', 'short message');
  const long = feedbackEmail({ ...full, message: 'x'.repeat(200) }).subject;
  equal(long, `Plot Feedback: ${'x'.repeat(57)}...`, 'long message is cut');
  equal(feedbackSnippet('  '), '(no message)', 'empty message');
  ok(!feedbackEmail({ ...full, message: 'hello\r\nBcc: someone@example.com' }).subject.includes('\n'), 'no line break reaches the subject');
});

Deno.test('the body says what they wrote, who, and links the Notion page', () => {
  const { text, html } = feedbackEmail(full);
  ok(text.includes('The calendar shows last week.\nIt was fine yesterday.'), 'the whole message, line breaks kept');
  ok(text.includes('Kind: Bug report'), 'kind');
  ok(text.includes('Who: filmfan (fan@example.com)'), 'username and email');
  ok(text.includes('Open the Notion page: https://www.notion.so/abc'), 'Notion link in text');
  ok(html.includes('<a href="https://www.notion.so/abc">Open the Notion page</a>'), 'Notion link in html');
  ok(text.includes('Feedback record: f-1'), 'record id');
  ok(!text.includes('Sent from:') && !text.includes('Screen:'), 'platform and screen are left out when unknown');
});

Deno.test('platform and screen are shown when the feedback carries them', () => {
  const { text } = feedbackEmail({ ...full, platform: 'iPhone app', screen: 'Calendar' });
  ok(text.includes('Sent from: iPhone app'), 'platform');
  ok(text.includes('Screen: Calendar'), 'screen');
});

Deno.test('a visitor who is not signed in is described as such', () => {
  const { text } = feedbackEmail({ ...full, signedIn: false, username: null, email: null });
  ok(text.includes('Who: Someone who was not signed in.'), 'anonymous');
});

Deno.test('a failed Notion filing is said plainly and no link is offered', () => {
  const { text, html } = feedbackEmail({ ...full, pageUrl: null, notionFailed: true });
  ok(text.includes('could not be filed in Notion'), 'says it failed');
  ok(!html.includes('<a '), 'no link');
  ok(!feedbackEmail({ ...full, pageUrl: 'javascript:alert(1)' }).html.includes('<a '), 'only https links');
});

Deno.test('what a person typed cannot add markup, and the copy has no em dashes', () => {
  const { html, text, subject } = feedbackEmail({ ...full, message: '<img src=x onerror=1>', username: '<b>x</b>' });
  ok(!html.includes('<img') && !html.includes('<b>x'), 'escaped');
  for (const s of [html, text, subject, feedbackEmail({ ...full, pageUrl: null }).text]) ok(!s.includes('\u2014'), 'no em dash');
});
